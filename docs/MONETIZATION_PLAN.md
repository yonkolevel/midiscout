# MIDIScout Monetization Plan

> Historical roadmap. As of 2026-09-11, PostHog analytics and surveys have been removed by owner direction, with no replacement analytics. The infrastructure rows below describe the previous implementation, not the current stack. Support now uses static links and explicitly copied local diagnostics.

## Current State Assessment

### Implemented Features (Complete)

| Category | Feature | Implementation | Notes |
|----------|---------|----------------|-------|
| **Core Monitoring** | Live MIDI message capture | `devices/midi.go` | 17 message types |
| | Device hot-plug detection | 500ms polling | Automatic listener setup |
| | Multi-device monitoring | `devices/store.go` | Thread-safe storage |
| **Filtering** | Filter by device | SideNav + App.tsx | Device favorites |
| | Filter by message type | FiltersBar.tsx | All MIDI types |
| | Grouped events view | EventStore + GroupedEventsTable | Proxyman-style correlation |
| **Display** | Color-coded messages | MessagesTable.tsx | Type-based colors |
| | Decoded detail view | DecodedView.tsx | Human-readable |
| | Raw hex/binary view | RawView.tsx | For debugging |
| | SysEx decoding | sysexDecoder.ts | 60+ manufacturers |
| | Event visualization | EventHeatBar, EventSparkline | Time-series graphs |
| **Actions** | Play/Pause capture | Toolbar.tsx | Via Wails events |
| | Clear all messages | store.go | Frontend + backend |
| | Select all (Cmd+A) | App.tsx | Keyboard shortcut |
| | Select + Delete | Multiple components | Bulk operations |
| **Export** | JSON export | app.go | With metadata |
| | CSV export | app.go | All fields |
| **UX** | Collapsible sidebar | SideNav.tsx | Persistent state |
| | Resizable detail panel | ResizeHandle.tsx | LocalStorage |
| | Keyboard shortcuts | App.tsx | Navigate/select |
| **Infrastructure** | Analytics | PostHog | Feature usage tracking |
| | Code signing | CI/CD | macOS + Windows |
| | Feedback collection | FeedbackModal | PostHog survey |

### NOT Implemented (From Your Draft)

| Feature | Priority | Complexity |
|---------|----------|------------|
| Send MIDI messages to device | High (Pro) | Medium |
| Virtual MIDI ports | High (Pro) | Medium |
| Onboarding screen | Medium | Low |
| Piano keyboard debug view | High (Pro) | Medium |
| Drum pad debug view | High (Pro) | Medium |
| Knob/Fader debug view | High (Pro) | Medium |
| Custom control layout builder | Low | High |
| Command sequencing/playback | Low | High |

---

## Monetization Strategy

### Confirmed Model: **Freemium with One-Time Pro License**

**Decisions Made:**
- One-time purchase (no subscription complexity)
- Feature-limited forever free (adoption-focused)
- First Pro feature: Send MIDI Messages
- Timeline: Fast launch (1-2 months)

### Tier Structure

#### Free Tier (Forever Free - Core Debugging)
- Live MIDI message monitoring (all 17 types)
- Filter by device and message type
- Decoded + Raw message views
- Grouped events view with visualizations
- Basic export (JSON/CSV)
- 5000 message limit (already implemented)

#### Pro Tier ($29 one-time)
- **All Free features, plus:**
- **Send MIDI Messages** - Create and send commands to devices (v1.0)
- **Saved message presets** - Quick-recall for testing (v1.0)
- **Unlimited message history** - Remove 5000 limit (v1.1)
- **Virtual MIDI Ports** - Create virtual inputs/outputs (v1.2)
- **Session recording** - Save/replay MIDI sessions (v1.3)

#### Pro+ Tier ($59 one-time) - Future
- **All Pro features, plus:**
- **Visual Debug Views** - Piano, Drum pads, Knobs, Faders
- **Custom control layouts** - Drag-and-drop builder
- **Command sequencing** - Build automation scripts

---

## Implementation Roadmap (1-2 Month Fast Launch)

### Week 1: License Infrastructure
**Files to modify:**
- `app.go` - Add license validation on startup
- `frontend/src/App.tsx` - Add license state and upgrade prompts
- `frontend/src/components/LicenseGate.tsx` - New component for Pro feature gates

**Tasks:**
1. Integrate Gumroad license key API (simplest option)
2. Store license key in local storage with validation cache
3. Add "Upgrade to Pro" button in toolbar when using gated feature
4. Create simple license input modal

### Week 2-3: Send MIDI Messages Feature
**Files to modify:**
- `devices/midi.go` - Add `SendMessage()` method using gomidi output
- `app.go` - Expose `SendMIDIMessage()` to frontend
- `frontend/src/components/SendMessageModal.tsx` - New modal for composing messages
- `frontend/src/components/MessagePresets.tsx` - Saved presets panel

**Tasks:**
1. Backend: Implement MIDI output port selection and message sending
2. Frontend: Create message composer UI (type selector, channel, data fields)
3. Frontend: Add preset save/load functionality (localStorage)
4. Add "Send" button to toolbar (Pro-gated)

### Week 4: Onboarding + Polish
**Files to create/modify:**
- `frontend/src/components/Onboarding.tsx` - First-run experience
- `frontend/src/components/ProBadge.tsx` - Visual indicator for Pro features

**Tasks:**
1. Create onboarding flow (3-4 screens: welcome, features, analytics consent)
2. Add Pro badges next to gated features
3. Polish upgrade prompts and purchase flow
4. Test end-to-end license activation

### Week 5-6: Launch Prep
1. Set up Gumroad store page
2. Record demo video (2-3 min)
3. Prepare Product Hunt assets
4. Write launch posts for Reddit/Twitter
5. Soft launch to collect feedback

### Post-Launch (v1.1+)
- Unlimited message history
- Virtual MIDI ports
- Session recording
- Visual debug views (Pro+)

---

## Pricing Justification

### Competitor Analysis

| Product | Price | Platform | Key Differentiator |
|---------|-------|----------|-------------------|
| MIDI Monitor (Snoize) | Free | macOS | Minimal features |
| MIDI-OX | Free | Windows | Dated UI |
| Protokol | $10 | macOS/Win | OSC focus |
| MIDI Wrench (iOS) | $3 | iOS | Mobile only |
| Pocket MIDI | $25 | macOS/Win | Pro features |

**MIDIScout Advantage:**
- Modern UI (React/Tailwind)
- Cross-platform (macOS + Windows)
- Grouped event correlation (unique)
- Visual debug views (Pro+)
- Active development

### Recommended Starting Price
- **Pro: $29** one-time (competitive with Pocket MIDI)
- **Pro+: $59** one-time (unique features)

---

## Marketing Channels

### Launch Strategy
1. **Product Hunt** - Schedule launch for Tuesday-Thursday
2. **Reddit** - r/synthesizers, r/ableton, r/WeAreTheMusicMakers
3. **Discord** - Elementary Audio, The Audio Programmer
4. **Twitter/X** - Music production + developer communities
5. **YouTube** - Demo videos, tutorials

### Content Ideas
- "How I built a MIDI debugger in Go + React"
- "Debugging Ableton Push MIDI communication"
- Comparison videos with existing tools

---

## Technical Implementation Notes

### License System Options

**Option A: Gumroad (Simplest)** - CONFIRMED
- One-time purchase
- License key validation via API
- Built-in payment processing
- ~8.5% fee + $0.30/sale

**Option B: Paddle (Best for SaaS)**
- Subscription support
- License key + device limits
- Tax handling (VAT, etc.)
- ~5-10% fee

**Option C: Self-hosted (Most control)**
- Custom Go license server
- JWT-based activation
- Offline grace period
- More development work

### Gumroad License API Integration

```go
// Validate license key via Gumroad API
// POST https://api.gumroad.com/v2/licenses/verify
// product_id: your_product_id
// license_key: user_provided_key
```

---

## Verification Plan

1. **License system:** Test activation flow end-to-end with test Gumroad product
2. **Send MIDI:** Verify message sending works across macOS/Windows with real devices
3. **Feature gates:** Confirm Pro features are properly hidden for free users
4. **Upgrade flow:** Test purchase → activation → feature unlock cycle

---

## Next Steps (Immediate)

1. **Create Gumroad account** and test product
2. **Implement license infrastructure** (Week 1)
3. **Build Send MIDI feature** (Week 2-3)
4. **Add onboarding** (Week 4)
5. **Prepare launch assets** (Week 5)
6. **Product Hunt launch** (Week 6)

---

## Revenue Projections (Conservative)

| Scenario | Monthly Sales | Annual Revenue |
|----------|---------------|----------------|
| Slow start | 10 Pro @ $29 | $3,480 |
| Moderate | 30 Pro @ $29 | $10,440 |
| Good traction | 100 Pro @ $29 | $34,800 |

**Break-even for indie income:** ~170 sales/month @ $29 = $5k/month
