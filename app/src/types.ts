export type Role = 'user' | 'admin';

export interface Sheikh {
  id: string;
  name: string; // without the «الشيخ» prefix
  bio: string;
  photo: string; // url
  placeholder?: boolean;
}

export interface Topic {
  id: string;
  sheikhId: string;
  title: string;
  kind: 'book' | 'series' | 'single'; // single = a standalone lecture (not a book/series) → hidden from «حسب الكتاب»
  description?: string;
  subject?: string; // العقيدة / الفقه / الحديث / السيرة — colour + filter
  course?: string; // e.g. «الدورة الصيفية ١٤٤٨» → grouped on Home as a study plan
  order?: number; // position inside the course
}

export type LectureStatus = 'ready' | 'pending' | 'processing' | 'placeholder';

export interface Lecture {
  id: string;
  sheikhId: string;
  topicId: string;
  title: string;
  date: string; // ISO date
  duration: number; // seconds (0 = unknown)
  audio?: string; // url
  status: LectureStatus;
  order?: number; // lesson number inside topic
  section?: string; // chapter of the book (e.g. «كتاب الطهارة») → headers on the topic page
  titleLocked?: boolean; // title set by hand/review → catalog-sync won't overwrite it
  contentVersion?: number; // bump to invalidate the cached content on devices
  addedAt?: number; // upload time (ms) → «جديد» badge
  featured?: boolean; // picked by admins → «مختارات» highlights
  featuredAt?: number;
  special?: boolean; // → «محاضرات مميزة» row on Home (under the course)
  pinned?: boolean; // special + shown first with the «محاضرة مثبتة» badge
}

export interface Catalog {
  version: number;
  updatedAt: number;
  sheikhs: Sheikh[];
  topics: Topic[];
  lectures: Lecture[];
}

export interface Segment {
  start: number;
  end: number;
  text: string;
  kind?: 'quran' | 'hadith';
  ref?: string; // e.g. "البقرة: 255" / "صحيح البخاري 1"
  url?: string;
}

export interface Chapter {
  start: number;
  title: string;
  summary?: string;
}

export interface MindNode {
  id: string;
  label: string;
  start?: number;
  note?: string;
  children?: MindNode[];
}

export interface Reference {
  kind: 'quran' | 'hadith' | 'book';
  text: string;
  source: string;
  url?: string;
  start?: number;
}

export interface QuizItem {
  q: string;
  options: string[];
  answer: number;
  explain?: string;
}

export interface LectureContent {
  id: string;
  version: number;
  summary: string;
  keyPoints: string[];
  chapters: Chapter[];
  transcript: Segment[];
  mindmap?: MindNode;
  references: Reference[];
  glossary: { term: string; meaning: string }[];
  quiz: QuizItem[];
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photo: string;
  role: Role;
  createdAt: number;
  lastSeen?: number;
}
