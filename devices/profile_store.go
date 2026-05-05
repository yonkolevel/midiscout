package devices

import (
	"encoding/json"
	"fmt"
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

// ListProfiles reads all valid profile JSON files from the store directory.
// Corrupt files are silently skipped.
func (s *ProfileStore) ListProfiles() ([]Profile, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entries, err := os.ReadDir(s.dir)
	if err != nil {
		if os.IsNotExist(err) {
			return []Profile{}, nil
		}
		return nil, fmt.Errorf("reading profile directory: %w", err)
	}

	var profiles []Profile
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		data, err := os.ReadFile(filepath.Join(s.dir, entry.Name()))
		if err != nil {
			continue
		}
		var p Profile
		if err := json.Unmarshal(data, &p); err != nil {
			continue // skip corrupt
		}
		profiles = append(profiles, p)
	}

	sort.SliceStable(profiles, func(i, j int) bool {
		return profiles[i].UpdatedAt.After(profiles[j].UpdatedAt)
	})

	return profiles, nil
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
