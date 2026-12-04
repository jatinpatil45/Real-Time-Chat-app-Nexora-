# NEXORA — Unified Cross-Platform Design System

This specification guarantees visual, typographic, and behavioral parity between the **React Web** application (`web/src/design-system/tokens.css`) and the **Native Android Jetpack Compose** application (`android/app/src/main/java/com/nexora/messaging/ui/theme/`).

---

## 1. Visual Philosophy

- **Minimal & Premium:** Generous breathing room, crisp subtle hairlines instead of heavy drop shadows, high-legibility typography, and disciplined use of brand color.
- **Dual-Theme First:** Both **Light** (crisp porcelain surfaces + electric cobalt accents) and **Dark** (deep midnight obsidian/navy layers + luminous cobalt accents) are first-class citizens with zero jarring flashes on load or switch.

---

## 2. Color Tokens (Web CSS <-> Android Compose Parity)

| Token Name | Light Mode | Dark Mode | Usage |
| :--- | :---: | :---: | :--- |
| `brandPrimary` | `#1A6BFF` | `#2B7FFF` | Primary CTAs, outgoing bubbles, active nav highlights |
| `brandPrimaryHover` | `#1458DB` | `#4D94FF` | Hover / pressed primary state |
| `brandContainer` | `#E8F0FF` | `#162C54` | Selected chat highlight, active nav pill, soft accents |
| `onBrand` | `#FFFFFF` | `#FFFFFF` | Text & icons on primary surfaces |
| `bgCanvas` | `#F6F8FB` | `#0B1120` | Deepest app canvas & conversation backdrop |
| `bgSidebar` | `#FFFFFF` | `#0E1628` | Left navigation rail & top headers |
| `bgPanel` | `#FFFFFF` | `#111B30` | Chat list panel, cards, modal/inspector surfaces |
| `bgElevated` | `#F0F3F8` | `#192642` | Search inputs, composer pills, icon button fills |
| `bubbleIncoming` | `#EEF2F7` | `#16233E` | Received message bubbles |
| `bubbleOutgoing` | `#1A6BFF` | `#2563EB` | Sent message bubbles |
| `textPrimary` | `#0F172A` | `#F1F5F9` | Headings, contact names, body messages |
| `textSecondary` | `#64748B` | `#94A3B8` | Previews, timestamps, labels, placeholders |
| `textMuted` | `#94A3B8` | `#64748B` | Subtle hints, dividers, metadata |
| `border` | `#E5EAF2` | `#1E2D4A` | Hairline 1px panel & card borders |
| `online` | `#16C47F` | `#16C47F` | Active presence dot & online indicator text |
| `danger` | `#EF4444` | `#F87171` | Destructive actions (Block, Delete, Validation errors) |
| `warning` | `#F59E0B` | `#FBBF24` | Phase notices & caution callouts |

---

## 3. Typography Scale

- **Web Font Stack:** `'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- **Android Font Stack:** Clean geometric `FontFamily.SansSerif` configured via `NexoraTypography` (`MaterialTheme.typography`).

| Role | Size | Weight | Line Height | Usage |
| :--- | :---: | :---: | :---: | :--- |
| `display` | `28px / 28sp` | `700` | `34px / 34sp` | Auth headings, large page titles (`Messages`) |
| `headline` | `20px / 20sp` | `700` | `26px / 26sp` | Section headers, profile name |
| `title` | `16px / 16sp` | `600` | `22px / 22sp` | Chat header name, card titles |
| `body` | `14px / 14sp` | `400` | `20px / 20sp` | Message bubbles, descriptions, inputs |
| `bodyMedium` | `14px / 14sp` | `500` | `20px / 20sp` | Contact names, nav items, buttons |
| `caption` | `12px / 12sp` | `400` | `16px / 16sp` | Message previews, timestamps, subtitles |
| `micro` | `11px / 11sp` | `600` | `14px / 14sp` | Unread pills, section eyebrows, status tags |

---

## 4. Spacing, Radii & Layout Breakpoints

- **Base Spacing Grid:** `4px` (`4, 8, 12, 16, 20, 24, 32, 40`)
- **Corner Radii:**
  - `sm`: `8px` (compact tags, buttons)
  - `md`: `12px` (form inputs, sidebar items)
  - `lg`: `16px` (cards, chat list rows, dialogs)
  - `bubble`: `18px` with `5px` directional corner tail
  - `pill`: `9999px` (search bar, message composer, avatars, badges)
- **Web Responsive Breakpoints:**
  - **Desktop (`>= 1024px`):** Persistent 3-column layout — Left Navigation Sidebar (`228px`) + Chat List Panel (`340px`) + Flexible Conversation Panel (with optional toggleable Contact Details drawer on `>= 1280px`).
  - **Tablet (`768px–1023px`):** Compact icon Left Navigation Rail (`76px`) + 2-column Chat List & Conversation split.
  - **Mobile (`< 768px`):** Bottom navigation bar (`Messages`, `Contacts`, `Profile`, `Settings`) + dedicated mobile Chat List <-> full-screen Conversation push/back transition.

---

## 5. Core Reusable Components (Both Platforms)

1. **`NexoraLogo`** — Custom geometric brand mark + optional wordmark.
2. **`Avatar`** — Circular initials/photo avatar with size variants (`sm`, `md`, `lg`, `xl`) and emerald online status dot.
3. **`Button`** — `primary`, `secondary`, `ghost`, and `danger` variants with consistent height and focus states.
4. **`Input` / `SearchBar`** — Pill search field and labeled form inputs with icon slots and error messaging.
5. **`Badge`** — Unread counter pill and Phase status tags.
6. **`ThemeToggle` / `AppearanceSelector`** — Synchronized Light / Dark / System mode switching.
7. **`PhaseNoticeBanner`** — Transparent Phase 1 UI-only status banner ensuring no fake auth or pretend message sending.
