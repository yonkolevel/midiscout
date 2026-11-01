package devices

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// ProfileStore handles CRUD operations for profile JSON files.
type ProfileStore struct {
	dir string
	mu  sync.RWMutex
}

// NewProfileStore creates a new ProfileStore for the given directory.
func NewProfileStore(dir string) *ProfileStore {
	return &ProfileStore{dir: dir}
}

// ProfileLibrary distinguishes a partial read from an ordinary empty library.
// Warnings contain filenames and reasons only, never profile contents.
type ProfileLibrary struct {
	Profiles []Profile `json:"profiles"`
	Warnings []string  `json:"warnings"`
}

// ListProfiles preserves skip-corrupt-files and the legacy CLI JSON shape:
// nil for an existing empty directory/read error, [] for a missing directory.
func (s *ProfileStore) ListProfiles() ([]Profile, error) {
	library, err := s.readProfileLibrary()
	return library.Profiles, err
}

// ReadProfileLibrary returns usable profiles alongside local per-file diagnostics.
func (s *ProfileStore) ReadProfileLibrary() (ProfileLibrary, error) {
	library, err := s.readProfileLibrary()
	if library.Profiles == nil {
		library.Profiles = []Profile{}
	}
	return library, err
}

func (s *ProfileStore) readProfileLibrary() (ProfileLibrary, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	library := ProfileLibrary{Warnings: []string{}}
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		if os.IsNotExist(err) {
			library.Profiles = []Profile{}
			return library, nil
		}
		return library, fmt.Errorf("reading profile directory: %w", err)
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		data, err := os.ReadFile(filepath.Join(s.dir, entry.Name()))
		if err != nil {
			// os.ReadFile wraps failures in *fs.PathError, whose Error() text
			// contains the absolute path and leaks the OS user/directory layout.
			// Report only the underlying reason, matching the documented contract.
			reason := err
			var pathErr *fs.PathError
			if errors.As(err, &pathErr) {
				reason = pathErr.Err
			}
			library.Warnings = append(library.Warnings, fmt.Sprintf("%s: unable to read file (%v)", entry.Name(), reason))
			continue
		}
		var p Profile
		if err := json.Unmarshal(data, &p); err != nil {
			// Decoder errors can quote content; expose only a safe diagnostic category.
			library.Warnings = append(library.Warnings, entry.Name()+": invalid profile JSON")
			continue
		}
		library.Profiles = append(library.Profiles, p)
	}
	sort.SliceStable(library.Profiles, func(i, j int) bool { return library.Profiles[i].UpdatedAt.After(library.Profiles[j].UpdatedAt) })
	return library, nil
}

// GetProfile reads a single profile by ID.
func (s *ProfileStore) GetProfile(id string) (*Profile, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	filePath := filepath.Join(s.dir, id+".json")
	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, fmt.Errorf("profile not found: %s", id)
	}

	var p Profile
	if err := json.Unmarshal(data, &p); err != nil {
		return nil, fmt.Errorf("corrupt profile: %s", id)
	}

	return &p, nil
}

// SaveProfile persists a profile to disk. If the profile has no ID, a UUID is
// generated. Timestamps are managed automatically. The directory is created
// lazily if it doesn't exist.
func (s *ProfileStore) SaveProfile(p *Profile) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now()

	if p.ID == "" {
		p.ID = uuid.New().String()
		p.CreatedAt = now
	}
	p.UpdatedAt = now

	if p.Controls == nil {
		p.Controls = []ProfileControl{}
	}

	// Ensure directory exists
	if err := os.MkdirAll(s.dir, 0755); err != nil {
		return fmt.Errorf("creating profile directory: %w", err)
	}

	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling profile: %w", err)
	}

	filePath := filepath.Join(s.dir, p.ID+".json")
	if err := os.WriteFile(filePath, data, 0644); err != nil {
		return fmt.Errorf("writing profile: %w", err)
	}

	return nil
}

// DeleteProfile removes a profile by ID.
func (s *ProfileStore) DeleteProfile(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	filePath := filepath.Join(s.dir, id+".json")
	if _, err := os.Stat(filePath); os.IsNotExist(err) {
		return fmt.Errorf("profile not found: %s", id)
	}

	return os.Remove(filePath)
}
