export const firebaseConfig = {
  apiKey: "AIzaSyDSdxlIvExSEMPNRI_X3Cn17jUaMDjoT4w",
  authDomain: "jiho-care-board.firebaseapp.com",
  projectId: "jiho-care-board",
  storageBucket: "jiho-care-board.firebasestorage.app",
  messagingSenderId: "155432167369",
  appId: "1:155432167369:web:41d259c6d742843c432a18",
  measurementId: "G-LN6YV77FEV"
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.apiKey !== "YOUR_API_KEY"
);

export const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
export const ROLES = ['엄마', '아빠', '할머니', '할아버지'];
export const MAX_LOGS = 300;
export const RECENT_DISPLAY_LIMIT = 10;

export const MEAL_ICON_MAP = {
  '식사': '🍚',
  '우유': '🍼',
  '간식·기타': '🍪',
  '약': '💊',
  '영양제': '🌿'
};

export const MEAL_CATEGORIES = ['식사', '우유', '간식·기타', '약', '영양제'];

export const DEFAULT_CHECKLIST = [
  { id: 1, text: '어린이집 여벌 옷 1벌 가방에 넣기', done: false, author: '엄마' },
  { id: 2, text: '하원 후 손발 깨끗이 씻기기', done: true, author: '아빠' }
];
