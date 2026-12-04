/**
 * Static UI layout preview data for NEXORA Phase 1.
 * Used strictly to demonstrate visual hierarchy, typography, spacing, and
 * responsive navigation before Firebase live streams are wired in Phase 2.
 */

export interface PreviewMessage {
  id: string;
  sender: 'them' | 'me';
  senderName?: string;
  text?: string;
  time: string;
  read?: boolean;
  kind?: 'text' | 'voice' | 'design-card';
  voiceDuration?: string;
}

export interface PreviewChat {
  id: string;
  name: string;
  handle: string;
  role: string;
  bio: string;
  type: 'direct' | 'group';
  online: boolean;
  statusLabel: string;
  lastMessage: string;
  time: string;
  unread: number;
  typing?: boolean;
  messages: PreviewMessage[];
}

export const PREVIEW_CURRENT_USER = {
  displayName: 'Alex Mercer',
  username: 'alex.mercer',
  email: 'alex.mercer@nexora.app',
  phone: '+91 98765 43210',
  bio: 'Product Designer & Systems Architect building NEXORA.',
  location: 'Mumbai, India',
};

export const PREVIEW_CHATS: PreviewChat[] = [
  {
    id: 'alex-johnson',
    name: 'Alex Johnson',
    handle: '@alex.johnson',
    role: 'Lead UI Designer',
    bio: 'Crafting minimal cross-platform messaging interfaces.',
    type: 'direct',
    online: true,
    statusLabel: 'Online',
    lastMessage: 'Thanks! Just reviewed the updated layout',
    time: '8:45 PM',
    unread: 2,
    typing: true,
    messages: [
      {
        id: 'm1',
        sender: 'them',
        text: 'Hey! How is the NEXORA Phase 1 foundation coming along?',
        time: '8:24 PM',
      },
      {
        id: 'm2',
        sender: 'me',
        text: 'Unified the design tokens across React Web and Jetpack Compose for both Light and Dark modes.',
        time: '8:27 PM',
        read: true,
      },
      {
        id: 'm3',
        sender: 'them',
        text: 'Nice! Does the desktop web layout adapt cleanly to mobile screens too?',
        time: '8:30 PM',
      },
      {
        id: 'm4',
        sender: 'me',
        text: 'Yes — 3-column desktop view with collapsible inspector, and responsive bottom nav + mobile conversation push on smaller screens.',
        time: '8:32 PM',
        read: true,
      },
      {
        id: 'm5',
        sender: 'them',
        kind: 'voice',
        voiceDuration: '0:42',
        time: '8:38 PM',
      },
      {
        id: 'm6',
        sender: 'me',
        kind: 'design-card',
        text: 'NEXORA Design Tokens v1.0 — Light & Midnight Dark',
        time: '8:41 PM',
        read: true,
      },
      {
        id: 'm7',
        sender: 'them',
        text: 'Thanks! Just reviewed the updated layout — super crisp and minimal.',
        time: '8:45 PM',
      },
    ],
  },
  {
    id: 'priya-shrestha',
    name: 'Priya Shrestha',
    handle: '@priya.s',
    role: 'Android Engineer',
    bio: 'Kotlin, Jetpack Compose & Material 3.',
    type: 'direct',
    online: true,
    statusLabel: 'Active now',
    lastMessage: 'Jetpack Compose theme matches web tokens',
    time: '7:18 PM',
    unread: 0,
    messages: [
      {
        id: 'p1',
        sender: 'them',
        text: 'Verified the color tokens in NexoraTheme.kt — midnight navy dark mode looks awesome on OLED.',
        time: '7:12 PM',
      },
      {
        id: 'p2',
        sender: 'me',
        text: 'Great! Next phase we will connect Firebase Auth and Firestore streams.',
        time: '7:15 PM',
        read: true,
      },
      {
        id: 'p3',
        sender: 'them',
        text: 'Jetpack Compose theme matches web tokens 1:1.',
        time: '7:18 PM',
      },
    ],
  },
  {
    id: 'nexora-core',
    name: 'NEXORA Core Team',
    handle: '4 members',
    role: 'Group Workspace',
    bio: 'Architecture, Firebase security rules, Web & Android engineering.',
    type: 'group',
    online: true,
    statusLabel: '4 members · 3 online',
    lastMessage: 'Siddharth: Security rules 10/10 tests passing',
    time: '6:05 PM',
    unread: 3,
    messages: [
      {
        id: 'g1',
        sender: 'them',
        senderName: 'Siddharth Lama',
        text: 'Firestore and Realtime Database rules passed all 10 emulator security tests.',
        time: '5:58 PM',
      },
      {
        id: 'g2',
        sender: 'them',
        senderName: 'Jenny Wilson',
        text: 'Awesome! Both Web and Android are linked to nexora-messaging-app.',
        time: '6:01 PM',
      },
      {
        id: 'g3',
        sender: 'me',
        text: 'Phase 1 UI foundation is ready for review before we wire Phase 2 live auth & messaging.',
        time: '6:05 PM',
        read: true,
      },
    ],
  },
  {
    id: 'siddharth-lama',
    name: 'Siddharth Lama',
    handle: '@sid.lama',
    role: 'Backend Architect',
    bio: 'Firebase, distributed systems & security rules.',
    type: 'direct',
    online: false,
    statusLabel: 'Last seen 18m ago',
    lastMessage: 'Firestore composite indexes are live',
    time: '4:40 PM',
    unread: 0,
    messages: [
      {
        id: 's1',
        sender: 'them',
        text: 'Firestore composite indexes are live in asia-south1.',
        time: '4:40 PM',
      },
    ],
  },
  {
    id: 'jenny-wilson',
    name: 'Jenny Wilson',
    handle: '@jenny.w',
    role: 'Product Manager',
    bio: 'Real-time collaboration & communication tools.',
    type: 'direct',
    online: true,
    statusLabel: 'Online',
    lastMessage: 'Let us review Phase 1 screens tomorrow',
    time: '2:15 PM',
    unread: 0,
    messages: [
      {
        id: 'j1',
        sender: 'them',
        text: 'Let us review Phase 1 screens tomorrow before kicking off Phase 2 authentication.',
        time: '2:15 PM',
      },
    ],
  },
  {
    id: 'arohi-dixit',
    name: 'Arohi Dixit',
    handle: '@arohi.dixit',
    role: 'QA & Accessibility Lead',
    bio: 'WCAG contrast, keyboard nav & mobile ergonomics.',
    type: 'direct',
    online: false,
    statusLabel: 'Last seen today at 11:01 AM',
    lastMessage: 'Contrast ratios pass AA in both themes',
    time: '11:01 AM',
    unread: 0,
    messages: [
      {
        id: 'a1',
        sender: 'them',
        text: 'Checked text contrast across Light and Dark surfaces — contrast ratios pass AA in both themes.',
        time: '11:01 AM',
      },
    ],
  },
];
