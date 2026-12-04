// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  addDoc,
  onSnapshot,
  collection,
} from 'firebase/firestore';
import {
  Plane,
  Wallet,
  Home,
  ShoppingBag,
  Car,
  Smartphone,
  Wine,
  Calendar,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Plus,
  Trash2,
  ArrowRightLeft,
  Sparkles,
  TrendingUp,
  Info,
  Sun,
  Compass,
  Check,
  History,
  Bot,
  Send,
  Users,
  Cloud,
  CloudOff,
  Share2,
  Undo2,
  MessageSquare,
  X,
  Loader2,
  UserCheck,
  Pencil,
  ChevronDown,
  ChevronUp,
  Bus,
  Bed,
  Utensils,
  Ticket,
  Clock,
  Layers,
  User,
  Lock,
  Mail,
  LogOut,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';

// --- INITIALISATION FIREBASE (PROJET BRAZIL-BUDGET) ---
const firebaseConfig =
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : {
        apiKey: 'AIzaSyDQ9lVtcbX6k-XivapslptnBiQqKFhDiFA',
        authDomain: 'brazil-budget.firebaseapp.com',
        projectId: 'brazil-budget',
        storageBucket: 'brazil-budget.firebasestorage.app',
        messagingSenderId: '521218299642',
        appId: '1:521218299642:web:944f2ec7668d6c2252db43',
        measurementId: 'G-YYQDR1FDZN',
      };
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'brazil-budget-prod';

// --- UTILITAIRES DE FORMATAGE & API GEMINI ---
function formatEUR(amount) {
  const num = Number(amount) || 0;
  return `${Math.round(num).toLocaleString('fr-FR')} €`;
}

function formatTimestamp(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getStatusStyle(margin) {
  if (margin >= 1000) {
    return {
      bg: 'bg-emerald-50 border-emerald-200',
      text: 'text-emerald-700',
      badge: 'bg-emerald-100 text-emerald-800',
      label: 'Confortable',
      icon: <CheckCircle2 className="w-6 h-6 text-emerald-600" />,
    };
  }
  if (margin >= 0) {
    return {
      bg: 'bg-amber-50 border-amber-200',
      text: 'text-amber-700',
      badge: 'bg-amber-100 text-amber-800',
      label: 'Équilibré',
      icon: <AlertTriangle className="w-6 h-6 text-amber-600" />,
    };
  }
  return {
    bg: 'bg-rose-50 border-rose-200',
    text: 'text-rose-700',
    badge: 'bg-rose-100 text-rose-800',
    label: 'Déficit',
    icon: <XCircle className="w-6 h-6 text-rose-600" />,
  };
}

async function fetchGeminiWithRetry(payload, userApiKey = '') {
  const envKey =
    typeof __gemini_api_key !== 'undefined' ? __gemini_api_key : '';
  const apiKey = userApiKey || envKey;
  if (!apiKey) {
    throw new Error('Clé API Gemini manquante');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const delays = [1000, 2000, 4000];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      if (attempt === delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

// --- HELPER PARTICIPANTS & CALCUL COÛT D'UN VOYAGE (DURÉE EN JOURS + PARTICIPANTS COCHÉS) ---
function getActiveParticipants(trip, data) {
  const members = Array.isArray(data?.members) ? data.members : [];
  if (!Array.isArray(trip.participants)) {
    return ['couple', ...members.map((m) => m.id)];
  }
  return trip.participants;
}

function getParticipantHeadcount(participantIds) {
  let count = 0;
  participantIds.forEach((pid) => {
    if (pid === 'couple') count += 2;
    else count += 1;
  });
  return Math.max(1, count);
}

function computeTripFinancials(trip, data = null) {
  const activePids = data
    ? getActiveParticipants(trip, data)
    : trip.participants || ['couple', 'emilao', 'noa'];
  const computedHeadcount = getParticipantHeadcount(activePids);
  const groupSize = Math.max(
    1,
    Number(trip.extraGuests || 0) + computedHeadcount
  );
  const days = Math.max(1, Number(trip.days) || 4);
  const nights = Math.max(0, days - 1);

  const transportPerPerson = Math.max(
    0,
    Number(trip.breakdown?.transportPerPerson) || 0
  );
  const lodgingPerNightGroup = Math.max(
    0,
    Number(trip.breakdown?.lodgingPerNightGroup) || 0
  );
  const activitiesTotalGroup = Math.max(
    0,
    Number(trip.breakdown?.activitiesTotalGroup) || 0
  );
  const foodPerDayPerson = Math.max(
    0,
    Number(trip.breakdown?.foodPerDayPerson) || 0
  );

  const sharedLodgingTotal = lodgingPerNightGroup * nights;
  const lodgingPerPerson = sharedLodgingTotal / groupSize;
  const activitiesPerPerson = activitiesTotalGroup / groupSize;
  const foodPerPerson = foodPerDayPerson * days;

  const costPerPerson =
    transportPerPerson + lodgingPerPerson + activitiesPerPerson + foodPerPerson;

  const isCouplePresent = activePids.includes('couple');
  const coupleCost = isCouplePresent ? Math.round(costPerPerson * 2) : 0;

  const memberCosts = {};
  const membersList = Array.isArray(data?.members)
    ? data.members
    : [
        { id: 'emilao', name: 'Emilao' },
        { id: 'noa', name: 'Noa' },
      ];
  membersList.forEach((m) => {
    memberCosts[m.id] = activePids.includes(m.id)
      ? Math.round(costPerPerson)
      : 0;
  });

  const emilaoCost = memberCosts['emilao'] || 0;
  const groupTotalCost = Math.round(costPerPerson * groupSize);
  const dailyPerPerson = Math.round(costPerPerson / days);

  const soloCoupleCost = Math.round(
    (transportPerPerson + foodPerPerson) * 2 +
      sharedLodgingTotal +
      activitiesTotalGroup
  );
  const groupSavingsForCouple = isCouplePresent
    ? Math.max(0, soloCoupleCost - coupleCost)
    : 0;

  return {
    activePids,
    groupSize,
    days,
    nights,
    costPerPerson: Math.round(costPerPerson),
    coupleCost,
    memberCosts,
    emilaoCost,
    groupTotalCost,
    dailyPerPerson,
    groupSavingsForCouple,
  };
}

// --- DONNÉES INITIALES (CHRIS, FATY, EMILAO & NOA — BRAZIL 2027 - BUDGET) ---
const DEFAULT_MEMBERS = [
  {
    id: 'emilao',
    name: 'Emilao',
    emoji: '✨',
    resources: {
      savings: 3800,
      monthlyIncome: 300,
      months: 5,
    },
    housing: {
      monthlyRent: 400,
      monthsRemaining: 4,
    },
    dailyMonthly: {
      groceries: 200,
      uber: 40,
      phone: 15,
      leisure: 130,
    },
    customExpenses: [],
  },
  {
    id: 'noa',
    name: 'Noa',
    emoji: '🌴',
    resources: {
      savings: 3600,
      monthlyIncome: 350,
      months: 5,
    },
    housing: {
      monthlyRent: 400,
      monthsRemaining: 4,
    },
    dailyMonthly: {
      groceries: 200,
      uber: 40,
      phone: 15,
      leisure: 130,
    },
    customExpenses: [],
  },
];

const DEFAULT_STATE = {
  tripTitle: 'Brazil 2027 - Budget',
  profiles: {
    partner1Name: 'Chris',
    partner2Name: 'Faty',
  },
  couple: {
    resources: {
      partner1Savings: 4500,
      partner1CrousMonthly: 521,
      crousMonths: 5,
      partner2Savings: 3500,
    },
    housing: {
      monthlyRent: 800,
      monthsRemaining: 4,
    },
    dailyMonthly: {
      groceries: 350,
      uber: 60,
      phone: 30,
      leisure: 200,
    },
    customExpenses: [],
  },
  members: DEFAULT_MEMBERS,
  trips: [
    {
      id: 'rio-nye',
      name: 'Rio de Janeiro (Nouvel An)',
      dates: '31 déc - 5 janv',
      month: 'Janvier',
      days: 6,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Élevé (Haute saison Rio)',
      breakdown: {
        transportPerPerson: 55,
        lodgingPerNightGroup: 0,
        activitiesTotalGroup: 120,
        foodPerDayPerson: 13,
      },
      note: 'Logement déjà payé — Bus depuis BH, soirées Copacabana et plages.',
      highlights: ['Copacabana', 'Feux d’artifice', 'Installation BH'],
    },
    {
      id: 'rio-carnaval',
      name: 'Rio de Janeiro (Carnaval)',
      dates: 'Février',
      month: 'Février',
      days: 5,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Très élevé (Carnaval)',
      breakdown: {
        transportPerPerson: 95,
        lodgingPerNightGroup: 160,
        activitiesTotalGroup: 120,
        foodPerDayPerson: 15,
      },
      note: 'Période haute saison — Mois le plus intense du semestre.',
      highlights: ['Blocos de rue', 'Sambódromo', 'Ipanema'],
    },
    {
      id: 'rio-weekends-bus',
      name: 'Week-ends Rio en car depuis BH',
      dates: 'Mars / Avril (cumulé)',
      month: 'Avril',
      days: 6,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Modéré (Bus de nuit)',
      breakdown: {
        transportPerPerson: 65,
        lodgingPerNightGroup: 80,
        activitiesTotalGroup: 60,
        foodPerDayPerson: 11,
      },
      note: 'Trajet de nuit en car confortable (Buser / Águia Branca) depuis Belo Horizonte.',
      highlights: [
        'Car de nuit économique',
        'Pain de Sucre',
        'Ambiance carioca',
      ],
    },
    {
      id: 'ilha-grande',
      name: 'Ilha Grande (Costa Verde)',
      dates: 'Avril / Mai',
      month: 'Avril',
      days: 4,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Moyen-Élevé (Île)',
      breakdown: {
        transportPerPerson: 85,
        lodgingPerNightGroup: 130,
        activitiesTotalGroup: 160,
        foodPerDayPerson: 14,
      },
      note: 'Traversée bateau depuis Angra dos Reis, plage de Lopes Mendes et excursions lagon.',
      highlights: ['Lopes Mendes', 'Lagon Bleu', 'Randonnée jungle'],
    },
    {
      id: 'fortaleza',
      name: 'Fortaleza & Cumbuco (Ceará)',
      dates: 'Mai',
      month: 'Mai',
      days: 6,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Moyen-Élevé (Vol interne)',
      breakdown: {
        transportPerPerson: 210,
        lodgingPerNightGroup: 115,
        activitiesTotalGroup: 240,
        foodPerDayPerson: 13,
      },
      note: 'Vol interne BH → Fortaleza + Airbnb et excursions buggy dans les dunes partagés.',
      highlights: ['Plages du Nordeste', 'Cumbuco & Lagunes', 'Buggy dunes'],
    },
    {
      id: 'lencois',
      name: 'Lençóis Maranhenses',
      dates: 'Mi-mai à fin mai',
      month: 'Mai',
      days: 5,
      included: true,
      optional: false,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Élevé (Excursions 4x4)',
      breakdown: {
        transportPerPerson: 270,
        lodgingPerNightGroup: 110,
        activitiesTotalGroup: 280,
        foodPerDayPerson: 14,
      },
      note: 'Apothéose avant le retour en France — Lagunes remplies à bloc en mai.',
      highlights: [
        'Dunes blanches',
        'Lagunes turquoise',
        'Barreirinhas & Atins',
      ],
    },
    {
      id: 'bolivia',
      name: 'Bolivie (La Paz, Salar d’Uyuni & Lagunes)',
      dates: 'Optionnel (Mars / Avril)',
      month: 'Mars',
      days: 7,
      included: false,
      optional: true,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Économique (Coût de vie bas)',
      breakdown: {
        transportPerPerson: 210,
        lodgingPerNightGroup: 52,
        activitiesTotalGroup: 220,
        foodPerDayPerson: 7,
      },
      note: 'Coût de la vie sur place très abordable (~7 €/jour repas, hébergement économique).',
      highlights: ['Salar d’Uyuni', 'La Paz', 'Lagunes andines'],
    },
    {
      id: 'venezuela',
      name: 'Venezuela (Canaima / Los Roques)',
      dates: 'Optionnel (Avril)',
      month: 'Avril',
      days: 6,
      included: false,
      optional: true,
      participants: ['couple', 'emilao', 'noa'],
      extraGuests: 0,
      costTier: 'Spécifique (Liaisons aériennes)',
      breakdown: {
        transportPerPerson: 260,
        lodgingPerNightGroup: 90,
        activitiesTotalGroup: 240,
        foodPerDayPerson: 10,
      },
      note: 'Option internationale à activer selon les vols et la marge globale de la coloc.',
      highlights: ['Canaima / Angel Falls', 'Caraïbes', 'Aventure'],
    },
  ],
  exchangeRate: 6.2,
  geminiApiKey: '',
};

const DEFAULT_ROOM_CODE = 'brazil-2027-coloc';

export default function App() {
  // --- ÉTATS AUTHENTIFICATION & SALLE PARTAGÉE ---
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [roomCode, setRoomCode] = useState(DEFAULT_ROOM_CODE);
  const [roomInput, setRoomInput] = useState(DEFAULT_ROOM_CODE);
  const [activeSlot, setActiveSlot] = useState('partner1'); // 'partner1' | 'partner2' | member.id
  const [syncStatus, setSyncStatus] = useState('connecting');

  // --- ÉTAT PRINCIPAL DU BUDGET ---
  const [data, setData] = useState(DEFAULT_STATE);
  const [historyLogs, setHistoryLogs] = useState([]);

  // --- ÉTATS INTERFACE ---
  const [activeTab, setActiveTab] = useState('couple'); // 'couple' | 'member:<id>' | 'trio' | 'timeline' | 'guide'
  const [timelineScope, setTimelineScope] = useState('couple');
  const [expandedTrips, setExpandedTrips] = useState({ fortaleza: true });
  const [editingProfileSlot, setEditingProfileSlot] = useState(null);
  const [profileNameDraft, setProfileNameDraft] = useState('');

  // Modal ajout d'un nouveau colocataire
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberSavings, setNewMemberSavings] = useState('3500');
  const [newMemberIncome, setNewMemberIncome] = useState('300');
  const [newMemberRent, setNewMemberRent] = useState('400');

  // Convertisseur EUR <-> BRL
  const [eurInput, setEurInput] = useState('10');
  const [brlInput, setBrlInput] = useState('62.00');

  // Formulaire extra couple
  const [newCoupleExtraName, setNewCoupleExtraName] = useState('');
  const [newCoupleExtraCost, setNewCoupleExtraCost] = useState('');
  const [newCoupleExtraMonth, setNewCoupleExtraMonth] = useState('Mars');

  // Formulaire extra colocataire individuel
  const [newMemberExtraName, setNewMemberExtraName] = useState('');
  const [newMemberExtraCost, setNewMemberExtraCost] = useState('');
  const [newMemberExtraMonth, setNewMemberExtraMonth] = useState('Mars');

  const [toastMessage, setToastMessage] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);

  // --- ÉTATS ASSISTANT IA ---
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      text: 'Salut la coloc (Chris, Faty, Emilao & Noa) ! Je pilote vos budgets individuels et les voyages communs de Brazil 2027 - Budget en direct 🇧🇷. Demandez-moi d’ajouter une destination, un colocataire ou de modifier la présence d’un membre sur un voyage !',
    },
  ]);
  const chatEndRef = useRef(null);

  const p1Name = data.profiles?.partner1Name || 'Chris';
  const p2Name = data.profiles?.partner2Name || 'Faty';
  const membersList = Array.isArray(data.members)
    ? data.members
    : DEFAULT_MEMBERS;
  const allColocNames = [p1Name, p2Name, ...membersList.map((m) => m.name)];

  const activeMemberObj = membersList.find((m) => m.id === activeSlot) || null;
  const activeActorName =
    activeSlot === 'partner1'
      ? p1Name
      : activeSlot === 'partner2'
      ? p2Name
      : activeMemberObj?.name || p1Name;

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  // --- 1. AUTHENTIFICATION FIREBASE ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (
          typeof __initial_auth_token !== 'undefined' &&
          __initial_auth_token
        ) {
          await signInWithCustomToken(auth, __initial_auth_token);
        }
      } catch (err) {
        console.error('Erreur auth token:', err);
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      if (u) {
        const label = `${u.displayName || ''} ${u.email || ''}`.toLowerCase();
        if (label.includes('noa')) {
          setActiveSlot('noa');
          setActiveTab('member:noa');
          setTimelineScope('member:noa');
        } else if (label.includes('emil')) {
          setActiveSlot('emilao');
          setActiveTab('member:emilao');
          setTimelineScope('member:emilao');
        } else if (label.includes('faty')) {
          setActiveSlot('partner2');
        } else if (label.includes('chris')) {
          setActiveSlot('partner1');
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleEmailAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      if (authMode === 'register') {
        const cred = await createUserWithEmailAndPassword(
          auth,
          authEmail.trim(),
          authPassword
        );
        if (authDisplayName.trim()) {
          await updateProfile(cred.user, {
            displayName: authDisplayName.trim(),
          });
        }
        showToast(
          `Compte créé ! Bienvenue ${authDisplayName.trim() || authEmail} 🇧🇷`
        );
      } else {
        await signInWithEmailAndPassword(auth, authEmail.trim(), authPassword);
        showToast('Connexion réussie !');
      }
    } catch (err) {
      const code = err?.code || '';
      if (
        code.includes('invalid-credential') ||
        code.includes('wrong-password') ||
        code.includes('user-not-found')
      ) {
        setAuthError(
          'E-mail ou mot de passe incorrect. Vérifie tes identifiants ou crée ton compte.'
        );
      } else if (code.includes('email-already-in-use')) {
        setAuthError(
          'Cet e-mail possède déjà un compte. Passe sur "Se connecter".'
        );
      } else if (code.includes('weak-password')) {
        setAuthError('Le mot de passe doit contenir au moins 6 caractères.');
      } else {
        setAuthError(err.message || 'Erreur lors de la connexion.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      showToast('Connecté avec Google !');
    } catch {
      setAuthError(
        'La fenêtre Google a été bloquée ou fermée. Utilise E-mail + Mot de passe.'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      showToast('Déconnecté.');
    } catch (e) {
      console.error(e);
    }
  };

  // --- 2. ÉCOUTE TEMPS RÉEL DU BUDGET & DE L'HISTORIQUE ---
  useEffect(() => {
    if (!user) return;
    setSyncStatus('connecting');

    const safeRoom =
      roomCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '') || DEFAULT_ROOM_CODE;
    const budgetDocRef = doc(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'skema_budgets_v4',
      safeRoom
    );
    const historyColRef = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `skema_history_v4_${safeRoom}`
    );

    const unsubBudget = onSnapshot(
      budgetDocRef,
      (snap) => {
        if (snap.exists()) {
          const remote = snap.data();
          let resolvedMembers = Array.isArray(remote.members)
            ? remote.members
            : null;
          if (!resolvedMembers) {
            if (remote.friend) {
              const legacyFriend = {
                id: 'emilao',
                name: remote.profiles?.friendName || 'Emilao',
                emoji: '✨',
                resources: {
                  ...DEFAULT_MEMBERS[0].resources,
                  ...(remote.friend.resources || {}),
                },
                housing: {
                  ...DEFAULT_MEMBERS[0].housing,
                  ...(remote.friend.housing || {}),
                },
                dailyMonthly: {
                  ...DEFAULT_MEMBERS[0].dailyMonthly,
                  ...(remote.friend.dailyMonthly || {}),
                },
                customExpenses: Array.isArray(remote.friend.customExpenses)
                  ? remote.friend.customExpenses
                  : [],
              };
              resolvedMembers = [legacyFriend, DEFAULT_MEMBERS[1]];
            } else {
              resolvedMembers = DEFAULT_MEMBERS;
            }
          }

          setData({
            ...DEFAULT_STATE,
            ...remote,
            tripTitle: remote.tripTitle || 'Brazil 2027 - Budget',
            profiles: { ...DEFAULT_STATE.profiles, ...(remote.profiles || {}) },
            couple: {
              ...DEFAULT_STATE.couple,
              ...(remote.couple || {}),
              resources: {
                ...DEFAULT_STATE.couple.resources,
                ...(remote.couple?.resources || {}),
              },
              housing: {
                ...DEFAULT_STATE.couple.housing,
                ...(remote.couple?.housing || {}),
              },
              dailyMonthly: {
                ...DEFAULT_STATE.couple.dailyMonthly,
                ...(remote.couple?.dailyMonthly || {}),
              },
              customExpenses: Array.isArray(remote.couple?.customExpenses)
                ? remote.couple.customExpenses
                : [],
            },
            members: resolvedMembers,
            trips: Array.isArray(remote.trips)
              ? remote.trips
              : DEFAULT_STATE.trips,
          });
          setSyncStatus('synced');
        } else {
          setDoc(budgetDocRef, DEFAULT_STATE)
            .then(() => setSyncStatus('synced'))
            .catch(() => setSyncStatus('error'));
        }
      },
      (err) => {
        console.error('Erreur snapshot budget:', err);
        setSyncStatus('error');
      }
    );

    const unsubHistory = onSnapshot(
      historyColRef,
      (snap) => {
        const logs = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        logs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        setHistoryLogs(logs);
      },
      (err) => {
        console.error('Erreur snapshot historique:', err);
      }
    );

    return () => {
      unsubBudget();
      unsubHistory();
    };
  }, [user, roomCode]);

  // --- SAUVEGARDE CLOUD + HISTORIQUE ---
  const commitBudgetChange = async (
    newState,
    actionDescription,
    actorOverride = null
  ) => {
    const previousSnapshot = JSON.parse(JSON.stringify(data));
    setData(newState);

    if (!user) return;
    setSyncStatus('saving');

    const safeRoom =
      roomCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '') || DEFAULT_ROOM_CODE;
    const budgetDocRef = doc(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'skema_budgets_v4',
      safeRoom
    );
    const historyColRef = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      `skema_history_v4_${safeRoom}`
    );

    try {
      await setDoc(budgetDocRef, newState);
      if (actionDescription) {
        await addDoc(historyColRef, {
          actor: actorOverride || activeActorName,
          slot: activeSlot,
          description: actionDescription,
          timestamp: Date.now(),
          previousStateJson: JSON.stringify(previousSnapshot),
        });
      }
      setSyncStatus('synced');
    } catch (err) {
      console.error('Erreur écriture Firestore:', err);
      setSyncStatus('error');
    }
  };

  const handleRestoreHistory = async (logItem) => {
    if (!logItem.previousStateJson) return;
    try {
      const restored = JSON.parse(logItem.previousStateJson);
      await commitBudgetChange(
        restored,
        `Restauration avant : "${logItem.description}"`
      );
      showToast('État précédent restauré et synchronisé !');
    } catch (e) {
      console.error('Erreur restauration:', e);
    }
  };

  // --- SÉLECTION D'IDENTITÉ + BASCULE AUTOMATIQUE D'ONGLET ---
  const handleSelectIdentity = (slot) => {
    setActiveSlot(slot);
    if (slot === 'partner1' || slot === 'partner2') {
      if (activeTab.startsWith('member:')) {
        setActiveTab('couple');
      }
      setTimelineScope('couple');
      const name = slot === 'partner1' ? p1Name : p2Name;
      showToast(`Connecté en tant que ${name}`);
    } else {
      const member = membersList.find((m) => m.id === slot);
      if (member) {
        setActiveTab(`member:${member.id}`);
        setTimelineScope(`member:${member.id}`);
        showToast(
          `Bienvenue ${member.name} ! Affichage de ton espace budget individuel.`
        );
      }
    }
  };

  const startEditingProfile = (slot, e) => {
    e.stopPropagation();
    setEditingProfileSlot(slot);
    if (slot === 'partner1') setProfileNameDraft(p1Name);
    else if (slot === 'partner2') setProfileNameDraft(p2Name);
    else {
      const m = membersList.find((item) => item.id === slot);
      setProfileNameDraft(m?.name || '');
    }
  };

  const saveProfileName = (slot) => {
    const trimmed = profileNameDraft.trim();
    setEditingProfileSlot(null);
    if (!trimmed) return;

    if (slot === 'partner1' || slot === 'partner2') {
      const oldName = slot === 'partner1' ? p1Name : p2Name;
      if (trimmed === oldName) return;
      const field = slot === 'partner1' ? 'partner1Name' : 'partner2Name';
      const nextState = {
        ...data,
        profiles: { ...data.profiles, [field]: trimmed },
      };
      commitBudgetChange(
        nextState,
        `Renommé profil "${oldName}" → "${trimmed}"`,
        trimmed
      );
      showToast(`Profil renommé en ${trimmed} !`);
    } else {
      const targetMember = membersList.find((m) => m.id === slot);
      if (!targetMember || trimmed === targetMember.name) return;
      const oldName = targetMember.name;
      const nextState = {
        ...data,
        members: membersList.map((m) =>
          m.id === slot ? { ...m, name: trimmed } : m
        ),
      };
      commitBudgetChange(
        nextState,
        `Renommé colocataire "${oldName}" → "${trimmed}"`,
        trimmed
      );
      showToast(`Colocataire renommé en ${trimmed} !`);
    }
  };

  // --- AJOUTER / SUPPRIMER UN COLOCATAIRE ---
  const handleAddColocataire = (e) => {
    e.preventDefault();
    const trimmed = newMemberName.trim();
    if (!trimmed) return;

    const newId =
      trimmed
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '') || `coloc-${Date.now()}`;

    const uniqueId = membersList.some((m) => m.id === newId)
      ? `${newId}-${Date.now().toString().slice(-3)}`
      : newId;

    const emojis = ['🌴', '🌊', '☀️', '🎒', '🦜', '🧭'];
    const chosenEmoji = emojis[membersList.length % emojis.length];

    const newMember = {
      id: uniqueId,
      name: trimmed,
      emoji: chosenEmoji,
      resources: {
        savings: Math.max(0, Number(newMemberSavings) || 0),
        monthlyIncome: Math.max(0, Number(newMemberIncome) || 0),
        months: 5,
      },
      housing: {
        monthlyRent: Math.max(0, Number(newMemberRent) || 400),
        monthsRemaining: 4,
      },
      dailyMonthly: {
        groceries: 200,
        uber: 40,
        phone: 15,
        leisure: 130,
      },
      customExpenses: [],
    };

    const updatedTrips = data.trips.map((t) => ({
      ...t,
      participants: [...getActiveParticipants(t, data), uniqueId],
    }));

    const nextState = {
      ...data,
      members: [...membersList, newMember],
      trips: updatedTrips,
    };

    commitBudgetChange(nextState, `Ajouté colocataire : ${trimmed}`);
    setNewMemberName('');
    setShowAddMemberModal(false);
    setActiveSlot(uniqueId);
    setActiveTab(`member:${uniqueId}`);
    setTimelineScope(`member:${uniqueId}`);
    showToast(`${trimmed} a été ajouté(e) à la coloc et synchronisé(e) !`);
  };

  const handleRemoveColocataire = (memberId) => {
    const target = membersList.find((m) => m.id === memberId);
    if (!target) return;
    const updatedMembers = membersList.filter((m) => m.id !== memberId);
    const updatedTrips = data.trips.map((t) => ({
      ...t,
      participants: getActiveParticipants(t, data).filter(
        (pid) => pid !== memberId
      ),
    }));

    const nextState = {
      ...data,
      members: updatedMembers,
      trips: updatedTrips,
    };

    commitBudgetChange(nextState, `Supprimé colocataire : ${target.name}`);
    setActiveSlot('partner1');
    setActiveTab('trio');
    setTimelineScope('couple');
    showToast(`${target.name} a été retiré(e) de la coloc.`);
  };

  // --- CALCULS FINANCIERS COMPLETS ---
  const stats = useMemo(() => {
    const p1CrousTotal =
      data.couple.resources.partner1CrousMonthly *
      data.couple.resources.crousMonths;
    const p1Total =
      Number(data.couple.resources.partner1Savings) + p1CrousTotal;
    const p2Total = Number(data.couple.resources.partner2Savings);
    const coupleResources = p1Total + p2Total;

    const coupleHousing =
      data.couple.housing.monthlyRent * data.couple.housing.monthsRemaining;

    const coupleMonthlyDaily =
      Number(data.couple.dailyMonthly.groceries) +
      Number(data.couple.dailyMonthly.uber) +
      Number(data.couple.dailyMonthly.phone) +
      Number(data.couple.dailyMonthly.leisure);

    const coupleDaily5Months = coupleMonthlyDaily * 5;
    const coupleLiving = coupleHousing + coupleDaily5Months;

    let coupleTripsActive = 0;
    let totalGroupSavingsCouple = 0;
    let allTripsGroupTotal = 0;
    const memberTripsMap = {};
    membersList.forEach((m) => {
      memberTripsMap[m.id] = 0;
    });

    data.trips.forEach((t) => {
      if (t.included) {
        const fin = computeTripFinancials(t, data);
        coupleTripsActive += fin.coupleCost;
        totalGroupSavingsCouple += fin.groupSavingsForCouple;
        allTripsGroupTotal += fin.groupTotalCost;
        membersList.forEach((m) => {
          memberTripsMap[m.id] =
            (memberTripsMap[m.id] || 0) + (fin.memberCosts[m.id] || 0);
        });
      }
    });

    const coupleCustomTotal = data.couple.customExpenses.reduce(
      (acc, item) => acc + Number(item.cost || 0),
      0
    );
    const coupleTripsAndExtras = coupleTripsActive + coupleCustomTotal;
    const coupleExpenses = coupleLiving + coupleTripsAndExtras;
    const coupleMargin = coupleResources - coupleExpenses;

    const membersStats = {};
    let membersResourcesSum = 0;
    let membersLivingSum = 0;
    let membersTripsAndExtrasSum = 0;
    let membersExpensesSum = 0;

    membersList.forEach((m) => {
      const incomeTotal =
        Number(m.resources?.monthlyIncome || 0) *
        Number(m.resources?.months || 5);
      const totalRes = Number(m.resources?.savings || 0) + incomeTotal;
      const totalHous =
        Number(m.housing?.monthlyRent || 0) *
        Number(m.housing?.monthsRemaining || 4);
      const monthlyDaily =
        Number(m.dailyMonthly?.groceries || 0) +
        Number(m.dailyMonthly?.uber || 0) +
        Number(m.dailyMonthly?.phone || 0) +
        Number(m.dailyMonthly?.leisure || 0);
      const daily5M = monthlyDaily * 5;
      const living = totalHous + daily5M;

      const activeTrips = memberTripsMap[m.id] || 0;
      const customTotal = (m.customExpenses || []).reduce(
        (acc, item) => acc + Number(item.cost || 0),
        0
      );
      const tripsAndExtras = activeTrips + customTotal;
      const expenses = living + tripsAndExtras;
      const margin = totalRes - expenses;

      membersStats[m.id] = {
        id: m.id,
        name: m.name,
        emoji: m.emoji || '✨',
        incomeTotal,
        totalResources: totalRes,
        totalHousing: totalHous,
        monthlyDailyTotal: monthlyDaily,
        totalDaily5Months: daily5M,
        totalLiving: living,
        activeTripsTotal: activeTrips,
        customExpensesTotal: customTotal,
        totalTripsAndExtras: tripsAndExtras,
        totalExpenses: expenses,
        remainingMargin: margin,
        weeklyGroceries: Math.round((m.dailyMonthly?.groceries || 0) / 4.33),
      };

      membersResourcesSum += totalRes;
      membersLivingSum += living;
      membersTripsAndExtrasSum += tripsAndExtras;
      membersExpensesSum += expenses;
    });

    const groupResources = coupleResources + membersResourcesSum;
    const groupLiving = coupleLiving + membersLivingSum;
    const groupTripsAndExtras = coupleTripsAndExtras + membersTripsAndExtrasSum;
    const groupExpenses = coupleExpenses + membersExpensesSum;
    const groupMargin = groupResources - groupExpenses;

    return {
      couple: {
        p1CrousTotal,
        p1Total,
        p2Total,
        totalResources: coupleResources,
        totalHousing: coupleHousing,
        monthlyDailyTotal: coupleMonthlyDaily,
        totalDaily5Months: coupleDaily5Months,
        totalLiving: coupleLiving,
        activeTripsTotal: coupleTripsActive,
        customExpensesTotal: coupleCustomTotal,
        totalTripsAndExtras: coupleTripsAndExtras,
        totalExpenses: coupleExpenses,
        remainingMargin: coupleMargin,
        totalGroupSavings: totalGroupSavingsCouple,
        weeklyGroceries: Math.round(data.couple.dailyMonthly.groceries / 4.33),
      },
      members: membersStats,
      group: {
        totalHeadcount: 2 + membersList.length,
        totalResources: groupResources,
        totalLiving: groupLiving,
        activeTripsTotal: allTripsGroupTotal,
        totalTripsAndExtras: groupTripsAndExtras,
        totalExpenses: groupExpenses,
        remainingMargin: groupMargin,
      },
    };
  }, [data, membersList]);

  // --- PLANNING MENSUEL (JANVIER À MAI) ---
  const monthlyBreakdown = useMemo(() => {
    const monthsConfig = [
      {
        name: 'Janvier',
        rentPaid: true,
        badge: 'Installation & Nouvel An',
        badgeColor: 'bg-emerald-100 text-emerald-800',
        highlights: [
          'Rio Nouvel An (31 déc - 5 janv) en groupe',
          'Installation à Savassi (Belo Horizonte)',
          'Loyer de janvier déjà réglé d’avance',
        ],
        advice: 'Démarrage serein grâce au loyer de janvier déjà payé.',
      },
      {
        name: 'Février',
        rentPaid: false,
        badge: 'Carnaval & Loyer',
        badgeColor: 'bg-amber-100 text-amber-800',
        highlights: [
          'Carnaval de Rio de Janeiro',
          'Reprise du loyer Savassi (Fév à Mai)',
          'Ambiance festive à Belo Horizonte',
        ],
        advice:
          'Réservez les transports et l’hébergement Carnaval le plus tôt possible.',
      },
      {
        name: 'Mars',
        rentPaid: false,
        badge: 'Minas Gerais / Option Bolivie',
        badgeColor: 'bg-sky-100 text-sky-800',
        highlights: [
          'Week-end à Ouro Preto (Minas Gerais)',
          'Créneau idéal si activation option Bolivie (coût de vie bas)',
          'Rythme de croisière à Savassi',
        ],
        advice:
          'La Bolivie est l’option internationale la plus économique grâce au coût sur place.',
      },
      {
        name: 'Avril',
        rentPaid: false,
        badge: 'Ilha Grande & Week-ends Rio',
        badgeColor: 'bg-purple-100 text-purple-800',
        highlights: [
          'Escapade nature à Ilha Grande (4 jours)',
          'Week-ends à Rio en car de nuit depuis BH',
          'Option Venezuela selon marge disponible',
        ],
        advice:
          'Plus vous êtes nombreux présents sur le voyage, plus la nuitée/pers baisse.',
      },
      {
        name: 'Mai',
        rentPaid: false,
        badge: 'Nordeste & Apothéose',
        badgeColor: 'bg-teal-100 text-teal-800',
        highlights: [
          'Fortaleza & Cumbuco (6 jours)',
          'Lençóis Maranhenses (mi-fin mai, lagunes pleines)',
          'Retour en France (30 mai)',
        ],
        advice:
          'Mi-mai est la meilleure période pour les lagunes des Lençóis Maranhenses.',
      },
    ];

    return monthsConfig.map((m) => {
      const coupleRent = m.rentPaid ? 0 : data.couple.housing.monthlyRent;

      const monthTrips = data.trips
        .filter((t) => t.included && t.month === m.name)
        .map((t) => ({
          ...t,
          fin: computeTripFinancials(t, data),
        }));

      const coupleMonthCustom = data.couple.customExpenses.filter(
        (c) => c.month === m.name
      );
      const coupleTripsSum = monthTrips.reduce(
        (s, t) => s + t.fin.coupleCost,
        0
      );
      const coupleCustomSum = coupleMonthCustom.reduce(
        (s, c) => s + Number(c.cost || 0),
        0
      );
      const totalCouple =
        coupleRent +
        stats.couple.monthlyDailyTotal +
        coupleTripsSum +
        coupleCustomSum;

      const perMemberMonth = {};
      let allMembersMonthTotal = 0;

      membersList.forEach((member) => {
        const mRent = m.rentPaid ? 0 : Number(member.housing?.monthlyRent || 0);
        const mDaily = stats.members[member.id]?.monthlyDailyTotal || 0;
        const mTrips = monthTrips.reduce(
          (s, t) => s + (t.fin.memberCosts[member.id] || 0),
          0
        );
        const mCustom = (member.customExpenses || [])
          .filter((c) => c.month === m.name)
          .reduce((s, c) => s + Number(c.cost || 0), 0);
        const mTotal = mRent + mDaily + mTrips + mCustom;

        perMemberMonth[member.id] = {
          rent: mRent,
          daily: mDaily,
          tripsAndExtras: mTrips + mCustom,
          total: mTotal,
        };
        allMembersMonthTotal += mTotal;
      });

      const totalGroup = totalCouple + allMembersMonthTotal;

      return {
        ...m,
        coupleRent,
        monthTrips,
        coupleTripsSum,
        coupleCustomSum,
        totalCouple,
        perMemberMonth,
        totalGroup,
      };
    });
  }, [data, membersList, stats.couple.monthlyDailyTotal, stats.members]);

  // --- HANDLERS COUPLE ---
  const updateCoupleResource = (field, value) => {
    const num = Math.max(0, Number(value) || 0);
    const oldVal = data.couple.resources[field];
    if (num === oldVal) return;

    const labels = {
      partner1Savings: `Épargne ${p1Name}`,
      partner1CrousMonthly: `Bourse mensuelle ${p1Name}`,
      partner2Savings: `Épargne ${p2Name}`,
    };
    const nextState = {
      ...data,
      couple: {
        ...data.couple,
        resources: { ...data.couple.resources, [field]: num },
      },
    };
    commitBudgetChange(
      nextState,
      `Modifié ${labels[field] || field} : ${oldVal} € → ${num} €`
    );
  };

  const updateCoupleDaily = (field, value) => {
    const num = Math.max(0, Number(value) || 0);
    const oldVal = data.couple.dailyMonthly[field];
    if (num === oldVal) return;

    const labels = {
      groceries: 'Courses couple',
      uber: 'Uber couple',
      phone: 'Téléphone couple',
      leisure: 'Sorties couple',
    };
    const nextState = {
      ...data,
      couple: {
        ...data.couple,
        dailyMonthly: { ...data.couple.dailyMonthly, [field]: num },
      },
    };
    commitBudgetChange(
      nextState,
      `Modifié ${labels[field]} : ${oldVal} € → ${num} €/mois`
    );
  };

  // --- HANDLERS COLOCATAIRES INDIVIDUELS ---
  const updateMemberResource = (memberId, field, value) => {
    const num = Math.max(0, Number(value) || 0);
    const member = membersList.find((m) => m.id === memberId);
    if (!member) return;
    const oldVal = member.resources[field];
    if (num === oldVal) return;

    const labels = {
      savings: `Épargne ${member.name}`,
      monthlyIncome: `Bourse/revenu mensuel ${member.name}`,
    };
    const nextState = {
      ...data,
      members: membersList.map((m) =>
        m.id === memberId
          ? { ...m, resources: { ...m.resources, [field]: num } }
          : m
      ),
    };
    commitBudgetChange(
      nextState,
      `Modifié ${labels[field] || field} : ${oldVal} € → ${num} €`
    );
  };

  const updateMemberDaily = (memberId, field, value) => {
    const num = Math.max(0, Number(value) || 0);
    const member = membersList.find((m) => m.id === memberId);
    if (!member) return;
    const oldVal = member.dailyMonthly[field];
    if (num === oldVal) return;

    const labels = {
      groceries: `Courses ${member.name}`,
      uber: `Uber ${member.name}`,
      phone: `Téléphone ${member.name}`,
      leisure: `Sorties ${member.name}`,
    };
    const nextState = {
      ...data,
      members: membersList.map((m) =>
        m.id === memberId
          ? { ...m, dailyMonthly: { ...m.dailyMonthly, [field]: num } }
          : m
      ),
    };
    commitBudgetChange(
      nextState,
      `Modifié ${labels[field]} : ${oldVal} € → ${num} €/mois`
    );
  };

  const updateMemberRent = (memberId, value) => {
    const num = Math.max(0, Number(value) || 0);
    const member = membersList.find((m) => m.id === memberId);
    if (!member) return;
    const oldVal = member.housing.monthlyRent;
    if (num === oldVal) return;

    const nextState = {
      ...data,
      members: membersList.map((m) =>
        m.id === memberId
          ? { ...m, housing: { ...m.housing, monthlyRent: num } }
          : m
      ),
    };
    commitBudgetChange(
      nextState,
      `Modifié loyer ${member.name} : ${oldVal} € → ${num} €/mois`
    );
  };

  // --- HANDLERS VOYAGES COMMUNS & PRÉSENCE PAR PARTICIPANT ---
  const toggleTrip = (id) => {
    const target = data.trips.find((t) => t.id === id);
    if (!target) return;
    const nextIncluded = !target.included;
    const fin = computeTripFinancials(target, data);
    const nextState = {
      ...data,
      trips: data.trips.map((t) =>
        t.id === id ? { ...t, included: nextIncluded } : t
      ),
    };
    commitBudgetChange(
      nextState,
      `${nextIncluded ? 'Activé' : 'Désactivé'} ${target.name} (${
        fin.costPerPerson
      } €/pers)`
    );
  };

  const toggleTripParticipant = (tripId, participantId) => {
    const target = data.trips.find((t) => t.id === tripId);
    if (!target) return;

    const currentPids = getActiveParticipants(target, data);
    const isCurrentlyIn = currentPids.includes(participantId);

    if (isCurrentlyIn && currentPids.length <= 1) {
      showToast('Il faut au moins un participant sur un voyage actif !');
      return;
    }

    const updatedPids = isCurrentlyIn
      ? currentPids.filter((pid) => pid !== participantId)
      : [...currentPids, participantId];

    const updatedTrip = { ...target, participants: updatedPids };
    const newFin = computeTripFinancials(updatedTrip, data);

    const participantLabel =
      participantId === 'couple'
        ? `Couple (${p1Name} & ${p2Name})`
        : membersList.find((m) => m.id === participantId)?.name ||
          participantId;

    const nextState = {
      ...data,
      trips: data.trips.map((t) => (t.id === tripId ? updatedTrip : t)),
    };

    commitBudgetChange(
      nextState,
      `${participantLabel} ${isCurrentlyIn ? 'retiré(e)' : 'présent(e)'} sur ${
        target.name
      } → ${newFin.costPerPerson} €/pers (${newFin.groupSize} voy.)`
    );
    showToast(
      `Mis à jour pour tout le monde : ${participantLabel} ${
        isCurrentlyIn ? 'absent(e)' : 'présent(e)'
      } (${newFin.costPerPerson} €/pers)`
    );
  };

  const updateTripDays = (id, newDays) => {
    const days = Math.min(21, Math.max(1, Number(newDays) || 1));
    const target = data.trips.find((t) => t.id === id);
    if (!target || target.days === days) return;

    const updatedTrip = { ...target, days };
    const newFin = computeTripFinancials(updatedTrip, data);

    const nextState = {
      ...data,
      trips: data.trips.map((t) => (t.id === id ? updatedTrip : t)),
    };
    commitBudgetChange(
      nextState,
      `Durée ${target.name} : ${target.days}j → ${days}j (${newFin.costPerPerson} €/pers)`
    );
  };

  const updateTripExtraGuests = (id, newExtra) => {
    const extraGuests = Math.min(10, Math.max(0, Number(newExtra) || 0));
    const target = data.trips.find((t) => t.id === id);
    if (!target || (target.extraGuests || 0) === extraGuests) return;

    const updatedTrip = { ...target, extraGuests };
    const newFin = computeTripFinancials(updatedTrip, data);

    const nextState = {
      ...data,
      trips: data.trips.map((t) => (t.id === id ? updatedTrip : t)),
    };
    commitBudgetChange(
      nextState,
      `Invités extérieurs ${target.name} : +${extraGuests} (${newFin.costPerPerson} €/pers)`
    );
  };

  const updateTripBreakdown = (id, field, value) => {
    const num = Math.max(0, Number(value) || 0);
    const target = data.trips.find((t) => t.id === id);
    if (!target) return;
    const oldVal = target.breakdown?.[field] ?? 0;
    if (num === oldVal) return;

    const fieldLabels = {
      transportPerPerson: 'transport/pers',
      lodgingPerNightGroup: 'hébergement/nuit groupe',
      activitiesTotalGroup: 'activités groupe',
      foodPerDayPerson: 'nourriture/jour/pers',
    };

    const updatedTrip = {
      ...target,
      breakdown: {
        ...target.breakdown,
        [field]: num,
      },
    };
    const newFin = computeTripFinancials(updatedTrip, data);

    const nextState = {
      ...data,
      trips: data.trips.map((t) => (t.id === id ? updatedTrip : t)),
    };
    commitBudgetChange(
      nextState,
      `Détail ${target.name} (${fieldLabels[field]}) : ${oldVal} € → ${num} € (${newFin.costPerPerson} €/pers)`
    );
  };

  const updateTripMonth = (id, month) => {
    const target = data.trips.find((t) => t.id === id);
    if (!target || target.month === month) return;

    const nextState = {
      ...data,
      trips: data.trips.map((t) => (t.id === id ? { ...t, month } : t)),
    };
    commitBudgetChange(
      nextState,
      `Déplacé ${target.name} : ${target.month} → ${month}`
    );
  };

  const updateTripNote = (id, noteText) => {
    const nextState = {
      ...data,
      trips: data.trips.map((t) =>
        t.id === id ? { ...t, note: noteText } : t
      ),
    };
    setData(nextState);
  };

  const saveTripNoteOnBlur = (id) => {
    const target = data.trips.find((t) => t.id === id);
    if (!target) return;
    commitBudgetChange(data, `Mis à jour la note de ${target.name}`);
  };

  // --- EXTRAS PERSONNALISÉS ---
  const handleAddCoupleExtra = (e) => {
    e.preventDefault();
    if (!newCoupleExtraName.trim() || !newCoupleExtraCost) return;
    const costNum = Math.max(0, Number(newCoupleExtraCost) || 0);
    const newItem = {
      id: `extra-c-${Date.now()}`,
      name: newCoupleExtraName.trim(),
      cost: costNum,
      month: newCoupleExtraMonth,
    };
    const nextState = {
      ...data,
      couple: {
        ...data.couple,
        customExpenses: [...data.couple.customExpenses, newItem],
      },
    };
    commitBudgetChange(
      nextState,
      `Extra couple ajouté : ${newItem.name} (+${costNum} € en ${newCoupleExtraMonth})`
    );
    setNewCoupleExtraName('');
    setNewCoupleExtraCost('');
  };

  const removeCoupleExtra = (extraId) => {
    const target = data.couple.customExpenses.find((c) => c.id === extraId);
    if (!target) return;
    const nextState = {
      ...data,
      couple: {
        ...data.couple,
        customExpenses: data.couple.customExpenses.filter(
          (item) => item.id !== extraId
        ),
      },
    };
    commitBudgetChange(
      nextState,
      `Supprimé extra couple : ${target.name} (-${target.cost} €)`
    );
  };

  const handleAddMemberExtra = (memberId, e) => {
    e.preventDefault();
    if (!newMemberExtraName.trim() || !newMemberExtraCost) return;
    const member = membersList.find((m) => m.id === memberId);
    if (!member) return;

    const costNum = Math.max(0, Number(newMemberExtraCost) || 0);
    const newItem = {
      id: `extra-m-${Date.now()}`,
      name: newMemberExtraName.trim(),
      cost: costNum,
      month: newMemberExtraMonth,
    };
    const nextState = {
      ...data,
      members: membersList.map((m) =>
        m.id === memberId
          ? { ...m, customExpenses: [...(m.customExpenses || []), newItem] }
          : m
      ),
    };
    commitBudgetChange(
      nextState,
      `Extra ${member.name} ajouté : ${newItem.name} (+${costNum} € en ${newMemberExtraMonth})`
    );
    setNewMemberExtraName('');
    setNewMemberExtraCost('');
  };

  const removeMemberExtra = (memberId, extraId) => {
    const member = membersList.find((m) => m.id === memberId);
    if (!member) return;
    const target = (member.customExpenses || []).find((c) => c.id === extraId);
    if (!target) return;

    const nextState = {
      ...data,
      members: membersList.map((m) =>
        m.id === memberId
          ? {
              ...m,
              customExpenses: (m.customExpenses || []).filter(
                (item) => item.id !== extraId
              ),
            }
          : m
      ),
    };
    commitBudgetChange(
      nextState,
      `Supprimé extra ${member.name} : ${target.name} (-${target.cost} €)`
    );
  };

  const handleReset = () => {
    commitBudgetChange(
      DEFAULT_STATE,
      `Réinitialisation aux valeurs initiales (${allColocNames.join(', ')})`
    );
    showToast('Valeurs initiales restaurées et synchronisées !');
  };

  // --- ASSISTANT IA COPILOTE ---
  const handleAskAI = async (e, customPromptText = null) => {
    if (e) e.preventDefault();
    const promptToRun = (customPromptText ?? aiPrompt).trim();
    if (!promptToRun || aiLoading) return;

    setAiPrompt('');
    setIsAiDrawerOpen(true);
    setAiMessages((prev) => [...prev, { role: 'user', text: promptToRun }]);
    setAiLoading(true);

    try {
      const systemInstruction = `Tu es l'assistant financier intelligent de TRAVEL BUDGETIZER pour le trajet "${
        data.tripTitle
      }" avec les colocataires : ${p1Name} & ${p2Name} (en couple), et ${membersList
        .map((m) => `${m.name} (id: ${m.id})`)
        .join(', ')}.
Tu as accès à l'état exact de tous leurs budgets et tu peux EXÉCUTER DIRECTEMENT des modifications dessus.

RÈGLE DE PARTICIPATION AUX VOYAGES :
Chaque voyage possède une liste "participants" contenant les IDs présents ("couple", ${membersList
        .map((m) => `"${m.id}"`)
        .join(
          ', '
        )}). Quand on te dit qu'un colocataire participe ou ne participe pas à un voyage, utilise TOGGLE_TRIP_PARTICIPANT.

IDs des voyages existants : rio-nye, rio-carnaval, rio-weekends-bus, ilha-grande, fortaleza, lencois, bolivia, venezuela.`;

      const userContextPrompt = `État actuel du budget JSON :
${JSON.stringify({
  tripTitle: data.tripTitle,
  profiles: data.profiles,
  couple: {
    ...data.couple,
    totaux: {
      budget: stats.couple.totalResources,
      depenses: stats.couple.totalExpenses,
      marge: stats.couple.remainingMargin,
    },
  },
  members: membersList.map((m) => ({
    id: m.id,
    name: m.name,
    resources: m.resources,
    housing: m.housing,
    dailyMonthly: m.dailyMonthly,
    totaux: stats.members[m.id],
  })),
  groupTotaux: stats.group,
  trips: data.trips.map((t) => ({
    id: t.id,
    name: t.name,
    month: t.month,
    days: t.days,
    included: t.included,
    participants: getActiveParticipants(t, data),
    breakdown: t.breakdown,
    coutsCalcules: computeTripFinancials(t, data),
  })),
})}

Demande de ${activeActorName} : "${promptToRun}"`;

      const payload = {
        contents: [{ role: 'user', parts: [{ text: userContextPrompt }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              reply: {
                type: 'STRING',
                description:
                  'Réponse claire, chaleureuse et chiffrée en français adressée au groupe.',
              },
              actions: {
                type: 'ARRAY',
                description: 'Liste des actions à exécuter sur le budget.',
                items: {
                  type: 'OBJECT',
                  properties: {
                    type: {
                      type: 'STRING',
                      enum: [
                        'UPDATE_COUPLE_DAILY',
                        'UPDATE_COUPLE_RESOURCE',
                        'UPDATE_COUPLE_HOUSING',
                        'UPDATE_MEMBER_DAILY',
                        'UPDATE_MEMBER_RESOURCE',
                        'UPDATE_MEMBER_HOUSING',
                        'TOGGLE_TRIP',
                        'TOGGLE_TRIP_PARTICIPANT',
                        'UPDATE_TRIP_DAYS',
                        'UPDATE_TRIP_BREAKDOWN',
                        'UPDATE_TRIP_MONTH',
                        'ADD_TRIP',
                        'ADD_CUSTOM_EXPENSE',
                      ],
                    },
                    targetOwner: {
                      type: 'STRING',
                      description:
                        'ID cible : "couple" ou ID d’un colocataire (ex: "emilao", "noa")',
                    },
                    field: {
                      type: 'STRING',
                    },
                    tripId: {
                      type: 'STRING',
                    },
                    value: {
                      type: 'NUMBER',
                    },
                    included: {
                      type: 'BOOLEAN',
                    },
                    name: {
                      type: 'STRING',
                    },
                    month: {
                      type: 'STRING',
                      enum: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai'],
                    },
                    newTripData: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        month: {
                          type: 'STRING',
                          enum: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai'],
                        },
                        days: { type: 'NUMBER' },
                        costTier: { type: 'STRING' },
                        note: { type: 'STRING' },
                        highlights: {
                          type: 'ARRAY',
                          items: { type: 'STRING' },
                        },
                        transportPerPerson: { type: 'NUMBER' },
                        lodgingPerNightGroup: { type: 'NUMBER' },
                        activitiesTotalGroup: { type: 'NUMBER' },
                        foodPerDayPerson: { type: 'NUMBER' },
                      },
                    },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      };

      const result = await fetchGeminiWithRetry(
        payload,
        data.geminiApiKey || ''
      );
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        throw new Error('Réponse vide de Gemini');
      }

      const parsed = JSON.parse(rawText);
      const actions = Array.isArray(parsed.actions) ? parsed.actions : [];

      if (actions.length > 0) {
        let updatedState = JSON.parse(JSON.stringify(data));
        const logSummaries = [];

        for (const act of actions) {
          switch (act.type) {
            case 'UPDATE_COUPLE_DAILY':
              if (act.field && typeof act.value === 'number') {
                updatedState.couple.dailyMonthly[act.field] = Math.max(
                  0,
                  act.value
                );
                logSummaries.push(`Couple ${act.field} → ${act.value} €/mois`);
              }
              break;
            case 'UPDATE_COUPLE_RESOURCE':
              if (act.field && typeof act.value === 'number') {
                updatedState.couple.resources[act.field] = Math.max(
                  0,
                  act.value
                );
                logSummaries.push(`Couple ${act.field} → ${act.value} €`);
              }
              break;
            case 'UPDATE_COUPLE_HOUSING':
              if (typeof act.value === 'number') {
                updatedState.couple.housing.monthlyRent = Math.max(
                  0,
                  act.value
                );
                logSummaries.push(`Loyer couple → ${act.value} €/mois`);
              }
              break;
            case 'UPDATE_MEMBER_DAILY':
              if (
                act.targetOwner &&
                act.field &&
                typeof act.value === 'number'
              ) {
                updatedState.members = updatedState.members.map((m) =>
                  m.id === act.targetOwner
                    ? {
                        ...m,
                        dailyMonthly: {
                          ...m.dailyMonthly,
                          [act.field]: Math.max(0, act.value),
                        },
                      }
                    : m
                );
                logSummaries.push(
                  `${act.targetOwner} ${act.field} → ${act.value} €/mois`
                );
              }
              break;
            case 'UPDATE_MEMBER_RESOURCE':
              if (
                act.targetOwner &&
                act.field &&
                typeof act.value === 'number'
              ) {
                updatedState.members = updatedState.members.map((m) =>
                  m.id === act.targetOwner
                    ? {
                        ...m,
                        resources: {
                          ...m.resources,
                          [act.field]: Math.max(0, act.value),
                        },
                      }
                    : m
                );
                logSummaries.push(
                  `${act.targetOwner} ${act.field} → ${act.value} €`
                );
              }
              break;
            case 'UPDATE_MEMBER_HOUSING':
              if (act.targetOwner && typeof act.value === 'number') {
                updatedState.members = updatedState.members.map((m) =>
                  m.id === act.targetOwner
                    ? {
                        ...m,
                        housing: {
                          ...m.housing,
                          monthlyRent: Math.max(0, act.value),
                        },
                      }
                    : m
                );
                logSummaries.push(
                  `Loyer ${act.targetOwner} → ${act.value} €/mois`
                );
              }
              break;
            case 'TOGGLE_TRIP':
              if (act.tripId) {
                updatedState.trips = updatedState.trips.map((t) =>
                  t.id === act.tripId
                    ? {
                        ...t,
                        included:
                          typeof act.included === 'boolean'
                            ? act.included
                            : !t.included,
                      }
                    : t
                );
                const tObj = updatedState.trips.find(
                  (t) => t.id === act.tripId
                );
                if (tObj) {
                  logSummaries.push(
                    `${tObj.included ? 'Activé' : 'Désactivé'} ${tObj.name}`
                  );
                }
              }
              break;
            case 'TOGGLE_TRIP_PARTICIPANT':
              if (act.tripId && act.targetOwner) {
                updatedState.trips = updatedState.trips.map((t) => {
                  if (t.id !== act.tripId) return t;
                  const curr = getActiveParticipants(t, updatedState);
                  const shouldBeIn =
                    typeof act.included === 'boolean'
                      ? act.included
                      : !curr.includes(act.targetOwner);
                  const nextPids = shouldBeIn
                    ? Array.from(new Set([...curr, act.targetOwner]))
                    : curr.filter((pid) => pid !== act.targetOwner);
                  return {
                    ...t,
                    participants: nextPids.length > 0 ? nextPids : curr,
                  };
                });
                logSummaries.push(
                  `Présence ${act.targetOwner} mise à jour sur ${act.tripId}`
                );
              }
              break;
            case 'UPDATE_TRIP_DAYS':
              if (act.tripId && typeof act.value === 'number') {
                const days = Math.min(21, Math.max(1, Math.round(act.value)));
                updatedState.trips = updatedState.trips.map((t) =>
                  t.id === act.tripId ? { ...t, days } : t
                );
                const tObj = updatedState.trips.find(
                  (t) => t.id === act.tripId
                );
                if (tObj) {
                  logSummaries.push(`Durée ${tObj.name} → ${days} jours`);
                }
              }
              break;
            case 'UPDATE_TRIP_BREAKDOWN':
              if (act.tripId && act.field && typeof act.value === 'number') {
                updatedState.trips = updatedState.trips.map((t) =>
                  t.id === act.tripId
                    ? {
                        ...t,
                        breakdown: {
                          ...t.breakdown,
                          [act.field]: Math.max(0, act.value),
                        },
                      }
                    : t
                );
                logSummaries.push(
                  `Ajusté ${act.tripId} (${act.field}) → ${act.value} €`
                );
              }
              break;
            case 'UPDATE_TRIP_MONTH':
              if (act.tripId && act.month) {
                updatedState.trips = updatedState.trips.map((t) =>
                  t.id === act.tripId ? { ...t, month: act.month } : t
                );
                logSummaries.push(`Déplacé ${act.tripId} en ${act.month}`);
              }
              break;
            case 'ADD_TRIP':
              if (act.newTripData && act.newTripData.name) {
                const nt = act.newTripData;
                const createdTrip = {
                  id: `trip-${Date.now()}-${Math.random()
                    .toString(36)
                    .slice(2, 5)}`,
                  name: nt.name,
                  dates: nt.month || 'Avril',
                  month: nt.month || 'Avril',
                  days: Math.max(1, Number(nt.days) || 4),
                  included: true,
                  optional: false,
                  participants: [
                    'couple',
                    ...updatedState.members.map((m) => m.id),
                  ],
                  extraGuests: 0,
                  costTier: nt.costTier || 'Estimation IA',
                  breakdown: {
                    transportPerPerson: Math.max(
                      0,
                      Number(nt.transportPerPerson) || 120
                    ),
                    lodgingPerNightGroup: Math.max(
                      0,
                      Number(nt.lodgingPerNightGroup) || 85
                    ),
                    activitiesTotalGroup: Math.max(
                      0,
                      Number(nt.activitiesTotalGroup) || 140
                    ),
                    foodPerDayPerson: Math.max(
                      0,
                      Number(nt.foodPerDayPerson) || 11
                    ),
                  },
                  note:
                    nt.note ||
                    'Voyage ajouté et chiffré par l’Assistant IA selon le coût de la vie local.',
                  highlights: Array.isArray(nt.highlights)
                    ? nt.highlights
                    : ['Découverte'],
                };
                updatedState.trips.push(createdTrip);
                const fin = computeTripFinancials(createdTrip, updatedState);
                logSummaries.push(
                  `Nouveau voyage "${createdTrip.name}" (${createdTrip.days}j, ${fin.costPerPerson} €/pers)`
                );
              }
              break;
            case 'ADD_CUSTOM_EXPENSE':
              if (act.name && typeof act.value === 'number') {
                const validMonths = [
                  'Janvier',
                  'Février',
                  'Mars',
                  'Avril',
                  'Mai',
                ];
                const chosenMonth = validMonths.includes(act.month)
                  ? act.month
                  : 'Mars';
                const targetOwner = act.targetOwner || 'couple';
                const expenseObj = {
                  id: `custom-${Date.now()}-${Math.random()
                    .toString(36)
                    .slice(2, 6)}`,
                  name: act.name,
                  cost: Math.max(0, act.value),
                  month: chosenMonth,
                };
                if (targetOwner === 'couple') {
                  updatedState.couple.customExpenses.push(expenseObj);
                  logSummaries.push(
                    `Extra Couple "${act.name}" (+${act.value} €)`
                  );
                } else {
                  updatedState.members = updatedState.members.map((m) =>
                    m.id === targetOwner
                      ? {
                          ...m,
                          customExpenses: [
                            ...(m.customExpenses || []),
                            expenseObj,
                          ],
                        }
                      : m
                  );
                  logSummaries.push(
                    `Extra ${targetOwner} "${act.name}" (+${act.value} €)`
                  );
                }
              }
              break;
            default:
              break;
          }
        }

        await commitBudgetChange(
          updatedState,
          `Action IA (${activeActorName}) : ${logSummaries.join(', ')}`,
          `Assistant IA (${activeActorName})`
        );
        showToast('Modification IA appliquée et synchronisée !');
      }

      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: parsed.reply,
          actionsApplied: actions.length > 0,
        },
      ]);
    } catch (err) {
      console.error('Erreur Assistant IA:', err);
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            !data.geminiApiKey && typeof __firebase_config === 'undefined'
              ? "Pour utiliser l'IA en ligne, renseigne ta clé gratuite Google AI Studio dans le champ en haut du chat IA (obtenue sur aistudio.google.com/apikey) !"
              : "Oups, j'ai rencontré un petit souci de connexion pour traiter cette demande. Réessaie dans un instant !",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveGeminiKey = (e) => {
    e.preventDefault();
    const cleaned = geminiKeyInput.trim();
    if (!cleaned) return;
    commitBudgetChange(
      { ...data, geminiApiKey: cleaned },
      'Configuré la clé API Google AI Studio pour le Copilote IA'
    );
    setGeminiKeyInput('');
    showToast('Clé API Gemini enregistrée et partagée pour le groupe !');
  };

  useEffect(() => {
    if (isAiDrawerOpen && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiMessages, isAiDrawerOpen]);

  // --- CONVERTISSEUR EUR <-> BRL ---
  const handleEurChange = (val) => {
    setEurInput(val);
    const num = parseFloat(val);
    if (!isNaN(num)) {
      setBrlInput((num * data.exchangeRate).toFixed(2));
    } else {
      setBrlInput('');
    }
  };

  const handleBrlChange = (val) => {
    setBrlInput(val);
    const num = parseFloat(val);
    if (!isNaN(num) && data.exchangeRate > 0) {
      setEurInput((num / data.exchangeRate).toFixed(2));
    } else {
      setEurInput('');
    }
  };

  const handleRateChange = (newRate) => {
    const rate = Math.max(0.1, parseFloat(newRate) || 6.2);
    setData({ ...data, exchangeRate: rate });
    const numEur = parseFloat(eurInput);
    if (!isNaN(numEur)) {
      setBrlInput((numEur * rate).toFixed(2));
    }
  };

  const handleSwitchRoom = (e) => {
    e.preventDefault();
    const cleaned = roomInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '');
    if (!cleaned) return;
    setRoomCode(cleaned);
    setShowShareModal(false);
    showToast(`Connecté à la salle partagée : ${cleaned}`);
  };

  const copyShareInfo = async () => {
    const shareText = `Rejoins notre espace TRAVEL BUDGETIZER (${allColocNames.join(
      ', '
    )}) ! Code de salle partagée : ${roomCode}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
        showToast('Code de salle copié dans le presse-papiers !');
        return;
      }
    } catch {
      // Fallback
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      showToast('Code de salle copié dans le presse-papiers !');
    } catch {
      showToast(`Code à copier manuellement : ${roomCode}`);
    }
  };

  const toggleExpandTrip = (id) => {
    setExpandedTrips((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // KPIs affichés dans la barre sticky selon l'onglet actif
  const activeMemberTabId = activeTab.startsWith('member:')
    ? activeTab.replace('member:', '')
    : null;
  const activeMemberTabObj = activeMemberTabId
    ? membersList.find((m) => m.id === activeMemberTabId)
    : null;
  const activeMemberTabStats = activeMemberTabId
    ? stats.members[activeMemberTabId]
    : null;

  const activeKpiScope =
    activeMemberTabObj && activeMemberTabStats
      ? {
          titleBudget: `Budget ${activeMemberTabObj.name}`,
          budget: activeMemberTabStats.totalResources,
          expenses: activeMemberTabStats.totalExpenses,
          margin: activeMemberTabStats.remainingMargin,
        }
      : activeTab === 'trio'
      ? {
          titleBudget: `Budget Coloc Total (${stats.group.totalHeadcount} pers.)`,
          budget: stats.group.totalResources,
          expenses: stats.group.totalExpenses,
          margin: stats.group.remainingMargin,
        }
      : {
          titleBudget: `Budget Couple (${p1Name} & ${p2Name})`,
          budget: stats.couple.totalResources,
          expenses: stats.couple.totalExpenses,
          margin: stats.couple.remainingMargin,
        };

  const activeKpiStyle = getStatusStyle(activeKpiScope.margin);

  // --- COMPOSANT CARTE VOYAGE PARTAGÉE AVEC CASES DE PRÉSENCE PAR PARTICIPANT ---
  const renderTripCard = (trip, highlightRole = 'couple') => {
    const fin = computeTripFinancials(trip, data);
    const isExpanded = !!expandedTrips[trip.id];

    const isRolePresent = fin.activePids.includes(highlightRole);
    const displayedMainCost =
      highlightRole === 'couple'
        ? fin.coupleCost
        : fin.memberCosts[highlightRole] || 0;

    const displayedSubLabel =
      highlightRole === 'couple'
        ? `Part couple (${p1Name} & ${p2Name})`
        : `Part ${
            membersList.find((m) => m.id === highlightRole)?.name ||
            highlightRole
          }`;

    return (
      <div
        key={trip.id}
        className={`rounded-2xl border transition-all overflow-hidden ${
          trip.included
            ? 'bg-white border-slate-200 shadow-xs'
            : 'bg-slate-50/80 border-slate-200/70 opacity-75'
        }`}
      >
        <div className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3 flex-1">
              <input
                type="checkbox"
                checked={trip.included}
                onChange={() => toggleTrip(trip.id)}
                className="mt-1 w-5 h-5 rounded accent-emerald-600 cursor-pointer shrink-0"
                title="Activer ou désactiver ce voyage pour le groupe"
              />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-bold text-slate-900 text-base">
                    {trip.name}
                  </h4>
                  {trip.optional && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                      Optionnel
                    </span>
                  )}

                  <select
                    value={trip.month}
                    onChange={(e) => updateTripMonth(trip.id, e.target.value)}
                    className="text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg px-2 py-0.5 cursor-pointer"
                  >
                    <option value="Janvier">Janvier</option>
                    <option value="Février">Février</option>
                    <option value="Mars">Mars</option>
                    <option value="Avril">Avril</option>
                    <option value="Mai">Mai</option>
                  </select>

                  <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                    <Clock className="w-3 h-3 text-amber-600" />
                    {fin.days} jour{fin.days > 1 ? 's' : ''}
                  </span>

                  <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 border border-sky-200">
                    <Users className="w-3 h-3" />
                    {fin.groupSize} présent{fin.groupSize > 1 ? 's' : ''}
                  </span>
                </div>

                {/* CASES DE PRÉSENCE SYNCHRONISÉES EN TEMPS RÉEL */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">
                    Présents :
                  </span>

                  <label
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer select-none ${
                      fin.activePids.includes('couple')
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                        : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={fin.activePids.includes('couple')}
                      onChange={() => toggleTripParticipant(trip.id, 'couple')}
                      className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                    />
                    <span>
                      {p1Name} & {p2Name} (2)
                    </span>
                  </label>

                  {membersList.map((m) => {
                    const isChecked = fin.activePids.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer select-none ${
                          isChecked
                            ? 'bg-purple-50 text-purple-900 border-purple-300'
                            : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleTripParticipant(trip.id, m.id)}
                          className="w-3.5 h-3.5 rounded accent-purple-600 cursor-pointer"
                        />
                        <span>
                          {m.emoji} {m.name}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <p className="text-xs text-slate-500 mt-2">{trip.note}</p>
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pl-8 sm:pl-0 shrink-0">
              <div className="text-right">
                <span className="text-[11px] font-semibold text-slate-400 block">
                  {displayedSubLabel}
                </span>
                {isRolePresent ? (
                  <span className="text-lg font-extrabold text-slate-900">
                    {formatEUR(displayedMainCost)}
                  </span>
                ) : (
                  <span className="text-sm font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">
                    Non participant (0 €)
                  </span>
                )}
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  {formatEUR(fin.costPerPerson)}/pers • Total groupe :{' '}
                  <strong>{formatEUR(fin.groupTotalCost)}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={() => toggleExpandTrip(trip.id)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isExpanded
                    ? 'bg-slate-900 text-white'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                }`}
              >
                <span>Détail +</span>
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>

        {isExpanded && (
          <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-white p-3.5 rounded-xl border border-amber-200/90 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    Durée du voyage
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Recalcule les {fin.nights} nuit{fin.nights > 1 ? 's' : ''}{' '}
                    d&apos;hôtel et les {fin.days} jours de repas.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateTripDays(trip.id, fin.days - 1)}
                    className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 font-extrabold text-xs">
                    {fin.days} j
                  </span>
                  <button
                    type="button"
                    onClick={() => updateTripDays(trip.id, fin.days + 1)}
                    className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-sky-200/90 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-600" />
                    Invités hors coloc (+{trip.extraGuests || 0})
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Total diviseur : <strong>{fin.groupSize} voyageurs</strong>{' '}
                    présents.
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {[0, 1, 2, 3].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => updateTripExtraGuests(trip.id, num)}
                      className={`w-7 h-7 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        (trip.extraGuests || 0) === num
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      +{num}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-950">
                Répartition ({fin.days}j, {fin.groupSize} pers.) :
              </span>
              <div className="flex flex-wrap items-center gap-3 font-bold">
                <span className="text-emerald-800">
                  Couple : {formatEUR(fin.coupleCost)}
                </span>
                {membersList.map((m) => (
                  <span key={m.id} className="text-purple-800">
                    {m.name} : {formatEUR(fin.memberCosts[m.id] || 0)}
                  </span>
                ))}
                <span className="text-slate-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                  Total Voyage : {formatEUR(fin.groupTotalCost)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Bus className="w-3.5 h-3.5 text-emerald-600" />
                  Transport individuel (€ / pers.)
                </label>
                <p className="text-[11px] text-slate-400 mb-1.5">
                  Avion ou car aller-retour par personne
                </p>
                <input
                  type="number"
                  value={trip.breakdown?.transportPerPerson ?? 0}
                  onChange={(e) =>
                    updateTripBreakdown(
                      trip.id,
                      'transportPerPerson',
                      e.target.value
                    )
                  }
                  className="w-full px-3 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Bed className="w-3.5 h-3.5 text-sky-600" />
                  Hébergement groupe (€ / nuit)
                </label>
                <p className="text-[11px] text-slate-400 mb-1.5">
                  × {fin.nights} nuit{fin.nights > 1 ? 's' : ''} ÷{' '}
                  {fin.groupSize} pers. ={' '}
                  <strong>
                    {Math.round(
                      ((trip.breakdown?.lodgingPerNightGroup || 0) *
                        fin.nights) /
                        fin.groupSize
                    )}{' '}
                    €/pers
                  </strong>
                </p>
                <input
                  type="number"
                  value={trip.breakdown?.lodgingPerNightGroup ?? 0}
                  onChange={(e) =>
                    updateTripBreakdown(
                      trip.id,
                      'lodgingPerNightGroup',
                      e.target.value
                    )
                  }
                  className="w-full px-3 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Ticket className="w-3.5 h-3.5 text-amber-600" />
                  Excursions / Buggy / Voiture groupe (€)
                </label>
                <p className="text-[11px] text-slate-400 mb-1.5">
                  Forfait groupe ÷ {fin.groupSize} pers. ={' '}
                  <strong>
                    {Math.round(
                      (trip.breakdown?.activitiesTotalGroup || 0) /
                        fin.groupSize
                    )}{' '}
                    €/pers
                  </strong>
                </p>
                <input
                  type="number"
                  value={trip.breakdown?.activitiesTotalGroup ?? 0}
                  onChange={(e) =>
                    updateTripBreakdown(
                      trip.id,
                      'activitiesTotalGroup',
                      e.target.value
                    )
                  }
                  className="w-full px-3 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Utensils className="w-3.5 h-3.5 text-purple-600" />
                  Nourriture & vie sur place (€ / jour / pers.)
                </label>
                <p className="text-[11px] text-slate-400 mb-1.5">
                  × {fin.days} jour{fin.days > 1 ? 's' : ''} ={' '}
                  <strong>
                    {(trip.breakdown?.foodPerDayPerson || 0) * fin.days} €/pers
                  </strong>
                </p>
                <input
                  type="number"
                  value={trip.breakdown?.foodPerDayPerson ?? 0}
                  onChange={(e) =>
                    updateTripBreakdown(
                      trip.id,
                      'foodPerDayPerson',
                      e.target.value
                    )
                  }
                  className="w-full px-3 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Notes d&apos;organisation ({allColocNames.join(', ')}) :
              </label>
              <input
                type="text"
                value={trip.note}
                onChange={(e) => updateTripNote(trip.id, e.target.value)}
                onBlur={() => saveTripNoteOnBlur(trip.id)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  // --- ÉCRAN DE CHARGEMENT INITIAL ---
  if (authLoading) {
    return (
      <div className="min-h-screen bg-emerald-950 flex flex-col items-center justify-center text-white p-4">
        <Loader2 className="w-10 h-10 animate-spin text-amber-400 mb-3" />
        <p className="text-sm font-semibold text-emerald-100">
          Connexion sécurisée à TRAVEL BUDGETIZER...
        </p>
      </div>
    );
  }

  // --- ÉCRAN DE CONNEXION / INSCRIPTION ---
  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-emerald-200/30">
          <div className="text-center mb-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold uppercase tracking-wider mb-3 border border-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Espace Privé Synchronisé ✈️
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-wide uppercase text-slate-900">
              TRAVEL BUDGETIZER
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
              Connecte-toi pour piloter vos budgets voyage en temps réel
            </p>
          </div>

          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-2 text-xs sm:text-sm font-bold rounded-lg transition cursor-pointer ${
                authMode === 'login'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`py-2 text-xs sm:text-sm font-bold rounded-lg transition cursor-pointer ${
                authMode === 'register'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Créer mon compte
            </button>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuthSubmit} className="space-y-3.5">
            {authMode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ton prénom ({allColocNames.join(', ')}...)
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    placeholder="Ex: Noa"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  placeholder="prenom@exemple.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mot de passe
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="•••••• (6 caractères min.)"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2"
            >
              {authSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : authMode === 'register' ? (
                'Créer mon compte et accéder'
              ) : (
                'Accéder au budget'
              )}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
            <div className="flex-1 h-px bg-slate-200" />
            <span>ou continuer avec</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authSubmitting}
            className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold rounded-xl border border-slate-300 transition cursor-pointer flex items-center justify-center gap-2"
          >
            <span className="text-base">🌐</span>
            Continuer avec Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans pb-16 relative">
      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-sm font-medium border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* MODAL SALLE PARTAGÉE */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-600" />
                Espace Synchronisé ({allColocNames.join(', ')})
              </h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mb-4">
              Tous les membres connectés à ce code voient les modifications et
              les participations aux voyages en direct. Tu peux aussi entrer un
              nouveau nom de salle pour un autre voyage !
            </p>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 mb-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase text-emerald-700 block">
                  Code de salle actuel
                </span>
                <span className="text-base font-extrabold text-emerald-950">
                  {roomCode}
                </span>
              </div>
              <button
                onClick={copyShareInfo}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
              >
                Copier
              </button>
            </div>

            <form onSubmit={handleSwitchRoom} className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Changer de salle ou démarrer un nouveau voyage :
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="ex: brazil-2027-coloc"
                  className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Rejoindre
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL AJOUTER UN NOUVEAU COLOCATAIRE */}
      {showAddMemberModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-600" />
                Ajouter un colocataire
              </h3>
              <button
                onClick={() => setShowAddMemberModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mb-4">
              Ce colocataire aura son propre profil en haut, son onglet budget
              individuel et sa case de présence sur chaque voyage commun !
            </p>

            <form onSubmit={handleAddColocataire} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Prénom du colocataire
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Léo, Maya, Lucas..."
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Épargne (€)
                  </label>
                  <input
                    type="number"
                    value={newMemberSavings}
                    onChange={(e) => setNewMemberSavings(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Revenu/mois (€)
                  </label>
                  <input
                    type="number"
                    value={newMemberIncome}
                    onChange={(e) => setNewMemberIncome(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Loyer/mois (€)
                  </label>
                  <input
                    type="number"
                    value={newMemberRent}
                    onChange={(e) => setNewMemberRent(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  Créer le budget colocataire
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HEADER MODERNE + PROFILS DYNAMIQUES (CHRIS, FATY, EMILAO, NOA + AJOUT) */}
      <header className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-300 text-xs font-extrabold tracking-wide uppercase">
                  <Sun className="w-3.5 h-3.5" />
                  {data.tripTitle || 'Brazil 2027 - Budget'} •{' '}
                  {allColocNames.join(', ')}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                    syncStatus === 'synced'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                      : syncStatus === 'saving' || syncStatus === 'connecting'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                      : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                  }`}
                >
                  {syncStatus === 'synced' && (
                    <Cloud className="w-3.5 h-3.5 text-emerald-300" />
                  )}
                  {(syncStatus === 'saving' || syncStatus === 'connecting') && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                  )}
                  {syncStatus === 'error' && (
                    <CloudOff className="w-3.5 h-3.5 text-rose-300" />
                  )}
                  {syncStatus === 'synced'
                    ? 'Cloud synchronisé'
                    : syncStatus === 'saving'
                    ? 'Sauvegarde...'
                    : syncStatus === 'connecting'
                    ? 'Connexion...'
                    : 'Hors ligne'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black tracking-wider uppercase">
                TRAVEL BUDGETIZER
              </h1>
              <p className="text-emerald-100/90 text-xs sm:text-sm mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-amber-300">
                  {data.tripTitle || 'Brazil 2027 - Budget'}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-4 h-4 text-amber-300" />
                  31 Décembre – 30 Mai (5 mois)
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-4 h-4 text-amber-300" />
                  Coloc de {stats.group.totalHeadcount} à Belo Horizonte
                </span>
              </p>
            </div>

            {/* SÉLECTEUR DES IDENTITÉS + BOUTON AJOUTER COLOCATAIRE */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex flex-wrap items-center bg-black/30 p-1.5 rounded-2xl border border-white/15 gap-1.5">
                <span className="text-xs text-emerald-200 px-2 font-medium hidden sm:inline">
                  <UserCheck className="w-3.5 h-3.5 inline mr-1" />
                  Qui es-tu ?
                </span>

                {/* BOUTON 1 : CHRIS */}
                {editingProfileSlot === 'partner1' ? (
                  <div className="flex items-center gap-1 bg-white rounded-xl px-2.5 py-1.5">
                    <input
                      type="text"
                      value={profileNameDraft}
                      onChange={(e) => setProfileNameDraft(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && saveProfileName('partner1')
                      }
                      autoFocus
                      className="w-20 text-xs font-bold text-slate-900 focus:outline-none"
                    />
                    <button
                      onClick={() => saveProfileName('partner1')}
                      className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => handleSelectIdentity('partner1')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                      activeSlot === 'partner1'
                        ? 'bg-amber-400 text-slate-950 shadow-xs'
                        : 'bg-white/5 text-white/90 hover:bg-white/15'
                    }`}
                  >
                    <span>👨🏽 {p1Name}</span>
                    <button
                      onClick={(e) => startEditingProfile('partner1', e)}
                      className={`p-0.5 rounded hover:bg-black/10 transition cursor-pointer ${
                        activeSlot === 'partner1'
                          ? 'text-slate-800'
                          : 'text-white/60'
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* BOUTON 2 : FATY */}
                {editingProfileSlot === 'partner2' ? (
                  <div className="flex items-center gap-1 bg-white rounded-xl px-2.5 py-1.5">
                    <input
                      type="text"
                      value={profileNameDraft}
                      onChange={(e) => setProfileNameDraft(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && saveProfileName('partner2')
                      }
                      autoFocus
                      className="w-20 text-xs font-bold text-slate-900 focus:outline-none"
                    />
                    <button
                      onClick={() => saveProfileName('partner2')}
                      className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => handleSelectIdentity('partner2')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                      activeSlot === 'partner2'
                        ? 'bg-amber-400 text-slate-950 shadow-xs'
                        : 'bg-white/5 text-white/90 hover:bg-white/15'
                    }`}
                  >
                    <span>👩🏽 {p2Name}</span>
                    <button
                      onClick={(e) => startEditingProfile('partner2', e)}
                      className={`p-0.5 rounded hover:bg-black/10 transition cursor-pointer ${
                        activeSlot === 'partner2'
                          ? 'text-slate-800'
                          : 'text-white/60'
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* BOUTONS DYNAMIQUES COLOCATAIRES (EMILAO, NOA, ETC.) */}
                {membersList.map((member) =>
                  editingProfileSlot === member.id ? (
                    <div
                      key={member.id}
                      className="flex items-center gap-1 bg-white rounded-xl px-2.5 py-1.5"
                    >
                      <input
                        type="text"
                        value={profileNameDraft}
                        onChange={(e) => setProfileNameDraft(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === 'Enter' && saveProfileName(member.id)
                        }
                        autoFocus
                        className="w-20 text-xs font-bold text-slate-900 focus:outline-none"
                      />
                      <button
                        onClick={() => saveProfileName(member.id)}
                        className="text-purple-700 hover:text-purple-900 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={member.id}
                      onClick={() => handleSelectIdentity(member.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                        activeSlot === member.id
                          ? 'bg-purple-500 text-white shadow-xs ring-2 ring-purple-300'
                          : 'bg-purple-500/25 text-purple-100 hover:bg-purple-500/40 border border-purple-400/30'
                      }`}
                    >
                      <span>
                        {member.emoji} {member.name}
                      </span>
                      <button
                        onClick={(e) => startEditingProfile(member.id, e)}
                        className="p-0.5 rounded hover:bg-black/10 transition text-white/80 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  )
                )}

                {/* BOUTON + AJOUTER UN COLOCATAIRE */}
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-amber-300 text-xs font-bold transition cursor-pointer"
                  title="Ajouter un nouveau colocataire"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Coloc</span>
                </button>
              </div>

              <button
                onClick={() => setShowShareModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition border border-white/20 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-amber-300" />
                {roomCode}
              </button>

              <button
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition border border-white/15 cursor-pointer"
                title="Réinitialiser"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {!user?.isAnonymous && (
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 text-xs font-semibold transition border border-rose-400/30 cursor-pointer"
                  title="Se déconnecter"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* BARRE DE SYNTHÈSE ADAPTATIVE + COMMANDE IA + ONGLETS */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-2">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  {activeKpiScope.titleBudget}
                </p>
                <p className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {formatEUR(activeKpiScope.budget)}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-2">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Dépenses Estimées
                </p>
                <div className="flex items-baseline gap-2">
                  <p className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    {formatEUR(activeKpiScope.expenses)}
                  </p>
                  <span className="text-xs text-slate-500 hidden lg:inline">
                    (
                    {Math.round(
                      (activeKpiScope.expenses / (activeKpiScope.budget || 1)) *
                        100
                    )}
                    %)
                  </span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`flex items-center justify-between border rounded-2xl px-4 py-2 transition-colors ${activeKpiStyle.bg}`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Marge Restante
                  </p>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${activeKpiStyle.badge}`}
                  >
                    {activeKpiStyle.label}
                  </span>
                </div>
                <p
                  className={`text-xl sm:text-2xl font-extrabold ${activeKpiStyle.text}`}
                >
                  {activeKpiScope.margin > 0
                    ? `+${formatEUR(activeKpiScope.margin)}`
                    : formatEUR(activeKpiScope.margin)}
                </p>
              </div>
              <div className="shrink-0">{activeKpiStyle.icon}</div>
            </div>
          </div>

          {/* BARRE DE COMMANDE IA RAPIDE */}
          <form
            onSubmit={(e) => handleAskAI(e)}
            className="mt-2.5 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <div className="absolute left-3.5 top-2.5 text-emerald-600 flex items-center gap-1 pointer-events-none">
                <Bot className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={`Instruction IA (${activeActorName}) : ex. "Noa ne vient pas sur Ilha Grande", "Ajoute 4 jours à Florianópolis"...`}
                className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-emerald-50/70 border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={aiLoading || !aiPrompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold rounded-xl transition cursor-pointer shrink-0"
            >
              {aiLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Exécuter</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAiDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs sm:text-sm font-semibold rounded-xl transition cursor-pointer shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden md:inline">Chat IA</span>
            </button>
          </form>

          {/* ONGLETS DE NAVIGATION DYNAMIQUES (COUPLE + EMILAO + NOA + GROUPE UNIFIÉ + PLANNING + GUIDE) */}
          <nav className="flex gap-2 mt-2.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => setActiveTab('couple')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'couple'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              Budget Couple ({p1Name} & {p2Name})
            </button>

            {membersList.map((member) => {
              const tabKey = `member:${member.id}`;
              const isSelected = activeTab === tabKey;
              return (
                <button
                  key={member.id}
                  onClick={() => setActiveTab(tabKey)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                    isSelected
                      ? 'bg-purple-700 text-white shadow-xs'
                      : 'bg-purple-50 text-purple-800 hover:bg-purple-100 border border-purple-200/70'
                  }`}
                >
                  <span>{member.emoji}</span>
                  <span>Budget {member.name}</span>
                </button>
              );
            })}

            <button
              onClick={() => setActiveTab('trio')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'trio'
                  ? 'bg-slate-900 text-amber-300 shadow-xs'
                  : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200/80'
              }`}
            >
              <Layers className="w-4 h-4" />
              Groupe & Voyages Communs ({stats.group.totalHeadcount})
            </button>

            <button
              onClick={() => setActiveTab('timeline')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'timeline'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <Calendar className="w-4 h-4" />
              Planning Mois par Mois
            </button>

            <button
              onClick={() => setActiveTab('guide')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'guide'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <Compass className="w-4 h-4" />
              Prix BH, R$ & Historique
              {historyLogs.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-200 text-emerald-950">
                  {historyLogs.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </div>

      {/* CONTENU PRINCIPAL */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* ===================================================================== */}
        {/* ONGLET 1 : BUDGET COUPLE (CHRIS & FATY)                               */}
        {/* ===================================================================== */}
        {activeTab === 'couple' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Répartition Budget Couple — {p1Name} & {p2Name} (
                    {formatEUR(stats.couple.totalResources)})
                  </h2>
                  <p className="text-sm text-slate-500">
                    Synchronisé avec l&apos;aventure de la coloc (
                    {allColocNames.join(', ')})
                  </p>
                </div>
                {stats.couple.totalGroupSavings > 0 && (
                  <div className="text-xs sm:text-sm font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl self-start">
                    🎉 Économie voyages partagés : +
                    {formatEUR(stats.couple.totalGroupSavings)} pour le couple
                  </div>
                )}
              </div>

              <div className="w-full h-5 bg-slate-100 rounded-full overflow-hidden flex p-0.5 border border-slate-200">
                {stats.couple.totalResources > 0 && (
                  <>
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (stats.couple.totalHousing /
                            stats.couple.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-emerald-600 h-full transition-all duration-300 first:rounded-l-full"
                    />
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (stats.couple.totalDaily5Months /
                            stats.couple.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-teal-400 h-full transition-all duration-300"
                    />
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (stats.couple.totalTripsAndExtras /
                            stats.couple.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-amber-400 h-full transition-all duration-300"
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-600 shrink-0" />
                  <span className="text-slate-600">
                    Loyers (4 mois) :{' '}
                    <strong className="text-slate-900">
                      {formatEUR(stats.couple.totalHousing)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-teal-400 shrink-0" />
                  <span className="text-slate-600">
                    Vie sur place (5 mois) :{' '}
                    <strong className="text-slate-900">
                      {formatEUR(stats.couple.totalDaily5Months)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-400 shrink-0" />
                  <span className="text-slate-600">
                    Voyages & Extras :{' '}
                    <strong className="text-slate-900">
                      {formatEUR(stats.couple.totalTripsAndExtras)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-3 h-3 rounded-full shrink-0 ${
                      stats.couple.remainingMargin >= 0
                        ? 'bg-slate-300'
                        : 'bg-rose-500'
                    }`}
                  />
                  <span className="text-slate-600">
                    Marge libre :{' '}
                    <strong
                      className={
                        stats.couple.remainingMargin >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }
                    >
                      {formatEUR(stats.couple.remainingMargin)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          1. Ressources ({p1Name} & {p2Name})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Épargne + Bourse / Revenus
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                      {formatEUR(stats.couple.totalResources)}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-800">
                          👨🏽 {p1Name}
                        </span>
                        <span className="text-sm font-bold text-emerald-700">
                          {formatEUR(stats.couple.p1Total)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">
                            Épargne départ (€)
                          </label>
                          <input
                            type="number"
                            value={data.couple.resources.partner1Savings}
                            onChange={(e) =>
                              updateCoupleResource(
                                'partner1Savings',
                                e.target.value
                              )
                            }
                            className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">
                            Bourse / mois (€)
                          </label>
                          <input
                            type="number"
                            value={data.couple.resources.partner1CrousMonthly}
                            onChange={(e) =>
                              updateCoupleResource(
                                'partner1CrousMonthly',
                                e.target.value
                              )
                            }
                            className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Bourse cumulée sur 5 mois :{' '}
                        {formatEUR(stats.couple.p1CrousTotal)}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-800">
                          👩🏽 {p2Name}
                        </span>
                        <span className="text-sm font-bold text-emerald-700">
                          {formatEUR(stats.couple.p2Total)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          Épargne avant départ (€)
                        </label>
                        <input
                          type="number"
                          value={data.couple.resources.partner2Savings}
                          onChange={(e) =>
                            updateCoupleResource(
                              'partner2Savings',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                        <Home className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          2. Logement Base Savassi
                        </h3>
                        <p className="text-xs text-slate-500">
                          400 €/pers • 800 €/mois couple
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {formatEUR(stats.couple.totalHousing)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-emerald-50 text-emerald-800 px-3 py-2 rounded-xl border border-emerald-200/70 mb-3">
                    <span className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Janvier déjà payé !
                    </span>
                    <span>Reste : Fév, Mar, Avr, Mai</span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-medium text-slate-600">
                      Loyer mensuel couple (€) :
                    </label>
                    <input
                      type="number"
                      value={data.couple.housing.monthlyRent}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        commitBudgetChange(
                          {
                            ...data,
                            couple: {
                              ...data.couple,
                              housing: {
                                ...data.couple.housing,
                                monthlyRent: val,
                              },
                            },
                          },
                          `Modifié loyer couple : ${data.couple.housing.monthlyRent} € → ${val} €/mois`
                        );
                      }}
                      className="w-28 px-3 py-1.5 text-sm font-semibold text-right bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                        <ShoppingBag className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          3. Vie Quotidienne Couple
                        </h3>
                        <p className="text-xs text-slate-500">
                          {formatEUR(stats.couple.monthlyDailyTotal)}/mois × 5
                          mois
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg">
                      {formatEUR(stats.couple.totalDaily5Months)}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <ShoppingBag className="w-4 h-4 text-emerald-600" />
                          Courses alimentation
                        </span>
                        <span className="font-bold text-slate-900">
                          {data.couple.dailyMonthly.groceries} €/mois{' '}
                          <span className="text-xs font-normal text-slate-500">
                            (~{stats.couple.weeklyGroceries} €/sem)
                          </span>
                        </span>
                      </div>
                      <input
                        type="range"
                        min="200"
                        max="600"
                        step="10"
                        value={data.couple.dailyMonthly.groceries}
                        onChange={(e) =>
                          updateCoupleDaily('groceries', e.target.value)
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Wine className="w-4 h-4 text-amber-500" />
                          Sorties, açaí, bars & restos
                        </span>
                        <span className="font-bold text-slate-900">
                          {data.couple.dailyMonthly.leisure} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="450"
                        step="10"
                        value={data.couple.dailyMonthly.leisure}
                        onChange={(e) =>
                          updateCoupleDaily('leisure', e.target.value)
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Car className="w-4 h-4 text-sky-600" />
                          Déplacements Uber / Transports
                        </span>
                        <span className="font-bold text-slate-900">
                          {data.couple.dailyMonthly.uber} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="150"
                        step="5"
                        value={data.couple.dailyMonthly.uber}
                        onChange={(e) =>
                          updateCoupleDaily('uber', e.target.value)
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-purple-600" />
                          Forfaits téléphone / eSIM
                        </span>
                        <span className="font-bold text-slate-900">
                          {data.couple.dailyMonthly.phone} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="80"
                        step="5"
                        value={data.couple.dailyMonthly.phone}
                        onChange={(e) =>
                          updateCoupleDaily('phone', e.target.value)
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                        <Plane className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          4. Voyages & Escapades (Part Couple : {p1Name} &{' '}
                          {p2Name})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Coche les participants présents sur chaque voyage ou
                          ouvre <strong>Détail +</strong>
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-amber-800 bg-amber-100 px-3 py-1.5 rounded-xl self-start sm:self-center">
                      Part Couple :{' '}
                      {formatEUR(stats.couple.totalTripsAndExtras)}
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {data.trips.map((trip) => renderTripCard(trip, 'couple'))}
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-200">
                    <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-emerald-600" />
                      Ajouter un extra spécifique au couple ({p1Name} & {p2Name}
                      )
                    </h4>

                    <form
                      onSubmit={handleAddCoupleExtra}
                      className="flex flex-col sm:flex-row gap-2.5"
                    >
                      <input
                        type="text"
                        placeholder="Ex: Week-end Ouro Preto, Assurance..."
                        value={newCoupleExtraName}
                        onChange={(e) => setNewCoupleExtraName(e.target.value)}
                        className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <select
                        value={newCoupleExtraMonth}
                        onChange={(e) => setNewCoupleExtraMonth(e.target.value)}
                        className="px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="Janvier">Janvier</option>
                        <option value="Février">Février</option>
                        <option value="Mars">Mars</option>
                        <option value="Avril">Avril</option>
                        <option value="Mai">Mai</option>
                      </select>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          placeholder="Montant €"
                          value={newCoupleExtraCost}
                          onChange={(e) =>
                            setNewCoupleExtraCost(e.target.value)
                          }
                          className="w-28 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition cursor-pointer shrink-0"
                        >
                          Ajouter
                        </button>
                      </div>
                    </form>

                    {data.couple.customExpenses.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {data.couple.customExpenses.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800">
                                {item.name}
                              </span>
                              <span className="text-xs bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md">
                                {item.month}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-bold text-slate-900">
                                {formatEUR(item.cost)}
                              </span>
                              <button
                                onClick={() => removeCoupleExtra(item.id)}
                                className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ONGLET DYNAMIQUE : BUDGET INDIVIDUEL COLOCATAIRE (EMILAO, NOA, ETC.)  */}
        {/* ===================================================================== */}
        {activeMemberTabObj && activeMemberTabStats && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-purple-800 text-white rounded-2xl p-5 sm:p-6 shadow-md">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-purple-200 text-xs font-bold uppercase tracking-wider">
                      {activeMemberTabObj.emoji} Espace Personnel Synchronisé
                    </span>
                    {activeMemberTabObj.id !== 'emilao' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveColocataire(activeMemberTabObj.id)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/30 hover:bg-rose-500/50 text-rose-100 text-[11px] font-semibold transition cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Retirer {activeMemberTabObj.name}
                      </button>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold">
                    Plan Budget Individuel — {activeMemberTabObj.name}
                  </h2>
                  <p className="text-purple-100/90 text-xs sm:text-sm mt-1">
                    Tes ressources propres, ton logement et ta vie quotidienne,
                    mis à jour en direct dès que tu coches ou décoches ta
                    présence sur un voyage commun.
                  </p>
                </div>

                <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-3.5 shrink-0">
                  <span className="text-xs text-purple-200 block">
                    Marge individuelle ({activeMemberTabObj.name})
                  </span>
                  <span className="text-2xl font-extrabold text-amber-300">
                    {activeMemberTabStats.remainingMargin > 0
                      ? `+${formatEUR(activeMemberTabStats.remainingMargin)}`
                      : formatEUR(activeMemberTabStats.remainingMargin)}
                  </span>
                </div>
              </div>

              <div className="w-full h-4 bg-black/30 rounded-full overflow-hidden flex p-0.5 mt-5 border border-white/15">
                {activeMemberTabStats.totalResources > 0 && (
                  <>
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (activeMemberTabStats.totalHousing /
                            activeMemberTabStats.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-purple-400 h-full transition-all duration-300 first:rounded-l-full"
                    />
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (activeMemberTabStats.totalDaily5Months /
                            activeMemberTabStats.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-sky-400 h-full transition-all duration-300"
                    />
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          (activeMemberTabStats.totalTripsAndExtras /
                            activeMemberTabStats.totalResources) *
                            100
                        )}%`,
                      }}
                      className="bg-amber-400 h-full transition-all duration-300"
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shrink-0" />
                  <span>
                    Loyers :{' '}
                    <strong>
                      {formatEUR(activeMemberTabStats.totalHousing)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shrink-0" />
                  <span>
                    Vie sur place :{' '}
                    <strong>
                      {formatEUR(activeMemberTabStats.totalDaily5Months)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
                  <span>
                    Part voyages :{' '}
                    <strong>
                      {formatEUR(activeMemberTabStats.totalTripsAndExtras)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                  <span>
                    Marge libre :{' '}
                    <strong>
                      {formatEUR(activeMemberTabStats.remainingMargin)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          1. Ressources {activeMemberTabObj.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Épargne + Bourse / Revenus (5 mois)
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg">
                      {formatEUR(activeMemberTabStats.totalResources)}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          Épargne avant départ (€)
                        </label>
                        <input
                          type="number"
                          value={activeMemberTabObj.resources.savings}
                          onChange={(e) =>
                            updateMemberResource(
                              activeMemberTabObj.id,
                              'savings',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">
                          Bourse / Aide (€/mois)
                        </label>
                        <input
                          type="number"
                          value={activeMemberTabObj.resources.monthlyIncome}
                          onChange={(e) =>
                            updateMemberResource(
                              activeMemberTabObj.id,
                              'monthlyIncome',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Cumul bourse/revenus sur 5 mois :{' '}
                      {formatEUR(activeMemberTabStats.incomeTotal)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                        <Home className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          2. Logement {activeMemberTabObj.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          4 mois restants (Février à Mai)
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {formatEUR(activeMemberTabStats.totalHousing)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-purple-50 text-purple-800 px-3 py-2 rounded-xl border border-purple-200/70 mb-3">
                    <span className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-purple-600" />
                      Janvier déjà réglé !
                    </span>
                    <span>Reste : Fév, Mar, Avr, Mai</span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-medium text-slate-600">
                      Loyer mensuel individuel (€) :
                    </label>
                    <input
                      type="number"
                      value={activeMemberTabObj.housing.monthlyRent}
                      onChange={(e) =>
                        updateMemberRent(activeMemberTabObj.id, e.target.value)
                      }
                      className="w-28 px-3 py-1.5 text-sm font-semibold text-right bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                        <ShoppingBag className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          3. Vie Quotidienne {activeMemberTabObj.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {formatEUR(activeMemberTabStats.monthlyDailyTotal)}
                          /mois × 5 mois
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg">
                      {formatEUR(activeMemberTabStats.totalDaily5Months)}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <ShoppingBag className="w-4 h-4 text-purple-600" />
                          Courses alimentation
                        </span>
                        <span className="font-bold text-slate-900">
                          {activeMemberTabObj.dailyMonthly.groceries} €/mois{' '}
                          <span className="text-xs font-normal text-slate-500">
                            (~{activeMemberTabStats.weeklyGroceries} €/sem)
                          </span>
                        </span>
                      </div>
                      <input
                        type="range"
                        min="100"
                        max="400"
                        step="10"
                        value={activeMemberTabObj.dailyMonthly.groceries}
                        onChange={(e) =>
                          updateMemberDaily(
                            activeMemberTabObj.id,
                            'groceries',
                            e.target.value
                          )
                        }
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Wine className="w-4 h-4 text-amber-500" />
                          Sorties, açaí, bars & restos
                        </span>
                        <span className="font-bold text-slate-900">
                          {activeMemberTabObj.dailyMonthly.leisure} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="40"
                        max="350"
                        step="10"
                        value={activeMemberTabObj.dailyMonthly.leisure}
                        onChange={(e) =>
                          updateMemberDaily(
                            activeMemberTabObj.id,
                            'leisure',
                            e.target.value
                          )
                        }
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Car className="w-4 h-4 text-sky-600" />
                          Déplacements Uber (partagés)
                        </span>
                        <span className="font-bold text-slate-900">
                          {activeMemberTabObj.dailyMonthly.uber} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="120"
                        step="5"
                        value={activeMemberTabObj.dailyMonthly.uber}
                        onChange={(e) =>
                          updateMemberDaily(
                            activeMemberTabObj.id,
                            'uber',
                            e.target.value
                          )
                        }
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-emerald-600" />
                          Forfait téléphone / eSIM
                        </span>
                        <span className="font-bold text-slate-900">
                          {activeMemberTabObj.dailyMonthly.phone} €/mois
                        </span>
                      </div>
                      <input
                        type="range"
                        min="5"
                        max="60"
                        step="5"
                        value={activeMemberTabObj.dailyMonthly.phone}
                        onChange={(e) =>
                          updateMemberDaily(
                            activeMemberTabObj.id,
                            'phone',
                            e.target.value
                          )
                        }
                        className="w-full accent-purple-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                        <Plane className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          4. Voyages Communs ({activeMemberTabObj.name})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Coche ou décoche ta présence sur chaque voyage : tout
                          se met à jour en direct !
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold text-purple-800 bg-purple-100 px-3 py-1.5 rounded-xl self-start sm:self-center">
                      Part {activeMemberTabObj.name} :{' '}
                      {formatEUR(activeMemberTabStats.totalTripsAndExtras)}
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {data.trips.map((trip) =>
                      renderTripCard(trip, activeMemberTabObj.id)
                    )}
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-200">
                    <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-purple-600" />
                      Ajouter une dépense personnelle pour{' '}
                      {activeMemberTabObj.name}
                    </h4>

                    <form
                      onSubmit={(e) =>
                        handleAddMemberExtra(activeMemberTabObj.id, e)
                      }
                      className="flex flex-col sm:flex-row gap-2.5"
                    >
                      <input
                        type="text"
                        placeholder="Ex: Shopping, week-end solo, assurance..."
                        value={newMemberExtraName}
                        onChange={(e) => setNewMemberExtraName(e.target.value)}
                        className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                      <select
                        value={newMemberExtraMonth}
                        onChange={(e) => setNewMemberExtraMonth(e.target.value)}
                        className="px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                      >
                        <option value="Janvier">Janvier</option>
                        <option value="Février">Février</option>
                        <option value="Mars">Mars</option>
                        <option value="Avril">Avril</option>
                        <option value="Mai">Mai</option>
                      </select>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          placeholder="Montant €"
                          value={newMemberExtraCost}
                          onChange={(e) =>
                            setNewMemberExtraCost(e.target.value)
                          }
                          className="w-28 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white text-sm font-semibold rounded-xl transition cursor-pointer shrink-0"
                        >
                          Ajouter
                        </button>
                      </div>
                    </form>

                    {(activeMemberTabObj.customExpenses || []).length > 0 && (
                      <div className="mt-3 space-y-2">
                        {(activeMemberTabObj.customExpenses || []).map(
                          (item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between bg-purple-50/60 px-3.5 py-2 rounded-xl border border-purple-200 text-sm"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-800">
                                  {item.name}
                                </span>
                                <span className="text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md">
                                  {item.month}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-bold text-slate-900">
                                  {formatEUR(item.cost)}
                                </span>
                                <button
                                  onClick={() =>
                                    removeMemberExtra(
                                      activeMemberTabObj.id,
                                      item.id
                                    )
                                  }
                                  className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ONGLET 3 : GROUPE & VOYAGES COMMUNS (TOUS LES COLOCATAIRES)           */}
        {/* ===================================================================== */}
        {activeTab === 'trio' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-emerald-500/20">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-extrabold uppercase tracking-wider mb-2">
                    ✈️ Consolidation Voyages en Commun •{' '}
                    {data.tripTitle || 'Brazil 2027 - Budget'}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold">
                    Budget Total des Voyages Communs ({allColocNames.join(', ')}
                    )
                  </h2>
                  <p className="text-slate-300 text-xs sm:text-sm mt-1">
                    Coche ou décoche qui participe à chaque voyage dans le
                    tableau ci-dessous : les parts et marges de chacun
                    s&apos;actualisent instantanément.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 shrink-0">
                  <div className="bg-white/10 border border-white/15 rounded-2xl px-4 py-3">
                    <span className="text-[11px] text-amber-200 uppercase font-bold block">
                      Total Voyages Communs
                    </span>
                    <span className="text-2xl font-black text-amber-300">
                      {formatEUR(stats.group.activeTripsTotal)}
                    </span>
                  </div>
                  <div className="bg-white/10 border border-white/15 rounded-2xl px-4 py-3">
                    <span className="text-[11px] text-emerald-200 uppercase font-bold block">
                      Marge Globale Coloc
                    </span>
                    <span className="text-2xl font-black text-emerald-300">
                      {stats.group.remainingMargin > 0
                        ? `+${formatEUR(stats.group.remainingMargin)}`
                        : formatEUR(stats.group.remainingMargin)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="bg-white rounded-2xl border-2 border-emerald-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                    👨🏽👩🏽 Couple ({p1Name} & {p2Name})
                  </span>
                  <button
                    onClick={() => setActiveTab('couple')}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Éditer →
                  </button>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Ressources (2 pers.) :
                    </span>
                    <strong className="text-slate-900">
                      {formatEUR(stats.couple.totalResources)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Vie sur place + Loyers :
                    </span>
                    <strong className="text-slate-800">
                      {formatEUR(stats.couple.totalLiving)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Voyages & Extras :</span>
                    <strong className="text-amber-700">
                      {formatEUR(stats.couple.totalTripsAndExtras)}
                    </strong>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex justify-between text-base font-extrabold">
                    <span>Marge Couple :</span>
                    <span
                      className={
                        stats.couple.remainingMargin >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }
                    >
                      {stats.couple.remainingMargin > 0
                        ? `+${formatEUR(stats.couple.remainingMargin)}`
                        : formatEUR(stats.couple.remainingMargin)}
                    </span>
                  </div>
                </div>
              </div>

              {membersList.map((member) => {
                const mStat = stats.members[member.id];
                if (!mStat) return null;
                return (
                  <div
                    key={member.id}
                    className="bg-white rounded-2xl border-2 border-purple-200 p-5 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg">
                        {member.emoji} {member.name} (1 pers.)
                      </span>
                      <button
                        onClick={() => setActiveTab(`member:${member.id}`)}
                        className="text-xs font-bold text-purple-700 hover:underline cursor-pointer"
                      >
                        Éditer →
                      </button>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Ressources propres :
                        </span>
                        <strong className="text-slate-900">
                          {formatEUR(mStat.totalResources)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Vie sur place + Loyers :
                        </span>
                        <strong className="text-slate-800">
                          {formatEUR(mStat.totalLiving)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          Voyages & Extras :
                        </span>
                        <strong className="text-amber-700">
                          {formatEUR(mStat.totalTripsAndExtras)}
                        </strong>
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex justify-between text-base font-extrabold">
                        <span>Marge {member.name} :</span>
                        <span
                          className={
                            mStat.remainingMargin >= 0
                              ? 'text-purple-700'
                              : 'text-rose-600'
                          }
                        >
                          {mStat.remainingMargin > 0
                            ? `+${formatEUR(mStat.remainingMargin)}`
                            : formatEUR(mStat.remainingMargin)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm overflow-x-auto">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Présence & Répartition des Voyages Communs
                  </h3>
                  <p className="text-sm text-slate-500">
                    Coche ou décoche chaque participant directement dans le
                    tableau : le coût par personne et le budget de chacun se
                    recalculent immédiatement.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold rounded-xl transition cursor-pointer self-start"
                >
                  <Plus className="w-4 h-4" />
                  Ajouter un colocataire
                </button>
              </div>

              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                    <th className="py-3 px-2">Destination</th>
                    <th className="py-3 px-2">Mois / Durée</th>
                    <th className="py-3 px-2 text-right">Coût / pers.</th>
                    <th className="py-3 px-2 text-right text-emerald-700">
                      Couple ({p1Name} & {p2Name})
                    </th>
                    {membersList.map((m) => (
                      <th
                        key={m.id}
                        className="py-3 px-2 text-right text-purple-700"
                      >
                        {m.emoji} {m.name}
                      </th>
                    ))}
                    <th className="py-3 px-2 text-right font-extrabold text-slate-900">
                      Total Voyage
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.trips.map((trip) => {
                    const fin = computeTripFinancials(trip, data);
                    const couplePresent = fin.activePids.includes('couple');
                    return (
                      <tr
                        key={trip.id}
                        className={
                          trip.included
                            ? 'bg-white'
                            : 'bg-slate-50/70 opacity-60'
                        }
                      >
                        <td className="py-3 px-2 font-bold text-slate-900 flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={trip.included}
                            onChange={() => toggleTrip(trip.id)}
                            className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                          />
                          <span>{trip.name}</span>
                        </td>
                        <td className="py-3 px-2 text-slate-600">
                          {trip.month} • <strong>{fin.days}j</strong> (
                          {fin.groupSize} voy.)
                        </td>
                        <td className="py-3 px-2 text-right text-slate-600">
                          {formatEUR(fin.costPerPerson)}
                        </td>
                        <td className="py-3 px-2 text-right">
                          <label className="inline-flex items-center justify-end gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={couplePresent}
                              onChange={() =>
                                toggleTripParticipant(trip.id, 'couple')
                              }
                              className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                            />
                            <span
                              className={`font-bold ${
                                couplePresent
                                  ? 'text-emerald-800'
                                  : 'text-slate-400 line-through'
                              }`}
                            >
                              {formatEUR(fin.coupleCost)}
                            </span>
                          </label>
                        </td>
                        {membersList.map((m) => {
                          const isPresent = fin.activePids.includes(m.id);
                          return (
                            <td key={m.id} className="py-3 px-2 text-right">
                              <label className="inline-flex items-center justify-end gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isPresent}
                                  onChange={() =>
                                    toggleTripParticipant(trip.id, m.id)
                                  }
                                  className="w-3.5 h-3.5 rounded accent-purple-600 cursor-pointer"
                                />
                                <span
                                  className={`font-bold ${
                                    isPresent
                                      ? 'text-purple-800'
                                      : 'text-slate-400 line-through'
                                  }`}
                                >
                                  {formatEUR(fin.memberCosts[m.id] || 0)}
                                </span>
                              </label>
                            </td>
                          );
                        })}
                        <td className="py-3 px-2 text-right font-extrabold text-slate-900">
                          {formatEUR(fin.groupTotalCost)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-50 font-extrabold text-sm">
                    <td colSpan={3} className="py-3.5 px-2 text-slate-900">
                      TOTAL DES VOYAGES ACTIFS DU GROUPE
                    </td>
                    <td className="py-3.5 px-2 text-right text-emerald-800">
                      {formatEUR(stats.couple.activeTripsTotal)}
                    </td>
                    {membersList.map((m) => (
                      <td
                        key={m.id}
                        className="py-3.5 px-2 text-right text-purple-800"
                      >
                        {formatEUR(stats.members[m.id]?.activeTripsTotal || 0)}
                      </td>
                    ))}
                    <td className="py-3.5 px-2 text-right text-slate-950 text-base">
                      {formatEUR(stats.group.activeTripsTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ONGLET 4 : PLANNING MOIS PAR MOIS                                     */}
        {/* ===================================================================== */}
        {activeTab === 'timeline' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    Chronologie & Flux Financier Mensuel (Janvier – Mai)
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Bascule entre la vue Couple, chaque colocataire ou la Coloc
                    complète.
                  </p>
                </div>

                <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl gap-1 self-start">
                  <button
                    onClick={() => setTimelineScope('couple')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      timelineScope === 'couple'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Couple ({p1Name} & {p2Name})
                  </button>
                  {membersList.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setTimelineScope(`member:${m.id}`)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        timelineScope === `member:${m.id}`
                          ? 'bg-purple-700 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                  <button
                    onClick={() => setTimelineScope('trio')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      timelineScope === 'trio'
                        ? 'bg-slate-900 text-amber-300 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Coloc ({stats.group.totalHeadcount})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-2 sm:gap-4 mt-6 pt-4 border-t border-slate-100 items-end h-44">
                {monthlyBreakdown.map((m) => {
                  const scopeMemberId = timelineScope.startsWith('member:')
                    ? timelineScope.replace('member:', '')
                    : null;
                  const getVal = (item) =>
                    scopeMemberId
                      ? item.perMemberMonth[scopeMemberId]?.total || 0
                      : timelineScope === 'trio'
                      ? item.totalGroup
                      : item.totalCouple;
                  const val = getVal(m);
                  const maxMonth = Math.max(
                    ...monthlyBreakdown.map((x) => getVal(x)),
                    1
                  );
                  const heightPercent = Math.max(
                    12,
                    Math.round((val / maxMonth) * 100)
                  );
                  return (
                    <div
                      key={m.name}
                      className="flex flex-col items-center h-full justify-end"
                    >
                      <span className="text-xs sm:text-sm font-extrabold text-slate-800 mb-1.5">
                        {formatEUR(val)}
                      </span>
                      <div
                        style={{ height: `${heightPercent}%` }}
                        className={`w-full max-w-[64px] rounded-t-xl transition-all duration-300 shadow-xs ${
                          scopeMemberId
                            ? 'bg-gradient-to-t from-purple-700 to-indigo-400'
                            : timelineScope === 'trio'
                            ? 'bg-gradient-to-t from-slate-900 to-amber-500'
                            : 'bg-gradient-to-t from-emerald-700 to-teal-500'
                        }`}
                      />
                      <span className="text-xs font-bold text-slate-700 mt-2">
                        {m.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {monthlyBreakdown.map((m) => {
                const scopeMemberId = timelineScope.startsWith('member:')
                  ? timelineScope.replace('member:', '')
                  : null;

                const rent = scopeMemberId
                  ? m.perMemberMonth[scopeMemberId]?.rent || 0
                  : timelineScope === 'trio'
                  ? m.coupleRent +
                    membersList.reduce(
                      (s, mem) => s + (m.perMemberMonth[mem.id]?.rent || 0),
                      0
                    )
                  : m.coupleRent;

                const daily = scopeMemberId
                  ? m.perMemberMonth[scopeMemberId]?.daily || 0
                  : timelineScope === 'trio'
                  ? stats.couple.monthlyDailyTotal +
                    membersList.reduce(
                      (s, mem) => s + (m.perMemberMonth[mem.id]?.daily || 0),
                      0
                    )
                  : stats.couple.monthlyDailyTotal;

                const tripsAndExtras = scopeMemberId
                  ? m.perMemberMonth[scopeMemberId]?.tripsAndExtras || 0
                  : timelineScope === 'trio'
                  ? m.coupleTripsSum +
                    m.coupleCustomSum +
                    membersList.reduce(
                      (s, mem) =>
                        s + (m.perMemberMonth[mem.id]?.tripsAndExtras || 0),
                      0
                    )
                  : m.coupleTripsSum + m.coupleCustomSum;

                const total = scopeMemberId
                  ? m.perMemberMonth[scopeMemberId]?.total || 0
                  : timelineScope === 'trio'
                  ? m.totalGroup
                  : m.totalCouple;

                return (
                  <div
                    key={m.name}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <h3 className="text-xl font-extrabold text-slate-900">
                          {m.name}
                        </h3>
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full ${m.badgeColor}`}
                        >
                          {m.badge}
                        </span>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 space-y-2 text-sm mb-4">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Loyer base :</span>
                          <span className="font-semibold text-slate-900">
                            {m.rentPaid ? (
                              <span className="text-emerald-600 font-bold">
                                Déjà payé (0 €)
                              </span>
                            ) : (
                              formatEUR(rent)
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">
                            Vie quotidienne :
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatEUR(daily)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">
                            Voyages & extras :
                          </span>
                          <span className="font-semibold text-amber-700">
                            {formatEUR(tripsAndExtras)}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-slate-200 flex justify-between font-extrabold text-base">
                          <span>Total {m.name} :</span>
                          <span className="text-emerald-800">
                            {formatEUR(total)}
                          </span>
                        </div>
                      </div>

                      {m.monthTrips.length > 0 && (
                        <div className="mb-3">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                            Voyages prévus ce mois-ci
                          </p>
                          <div className="space-y-1.5">
                            {m.monthTrips.map((t) => {
                              const costShown = scopeMemberId
                                ? t.fin.memberCosts[scopeMemberId] || 0
                                : timelineScope === 'trio'
                                ? t.fin.groupTotalCost
                                : t.fin.coupleCost;
                              return (
                                <div
                                  key={t.id}
                                  className="flex items-center justify-between text-xs font-semibold bg-amber-50 text-amber-900 px-2.5 py-1.5 rounded-lg border border-amber-200/70"
                                >
                                  <span>
                                    ✈️ {t.name} ({t.fin.days}j)
                                  </span>
                                  <span>{formatEUR(costShown)}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <ul className="space-y-1.5 text-xs text-slate-600 mb-4">
                        {m.highlights.map((h, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-emerald-600 font-bold">
                              •
                            </span>
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500 italic">
                      <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{m.advice}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* ONGLET 5 : PRIX BH, CONVERTISSEUR R$ & HISTORIQUE COLLABORATIF        */}
        {/* ===================================================================== */}
        {activeTab === 'guide' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-br from-emerald-900 to-teal-900 text-white rounded-2xl p-5 sm:p-6 shadow-md">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                    <ArrowRightLeft className="w-5 h-5 text-amber-300" />
                    Convertisseur Express Euro (€) ↔ Devise Locale (R$)
                  </h2>
                  <p className="text-emerald-100/80 text-xs sm:text-sm mt-0.5">
                    Ajuste le taux de change selon la destination pour vérifier
                    les prix sur place en direct
                  </p>
                </div>

                <div className="flex items-center gap-2 bg-white/10 px-3 py-2 rounded-xl border border-white/15 self-start">
                  <span className="text-xs text-emerald-100">Taux : 1 € =</span>
                  <input
                    type="number"
                    step="0.05"
                    value={data.exchangeRate}
                    onChange={(e) => handleRateChange(e.target.value)}
                    className="w-16 px-2 py-1 text-sm font-bold text-slate-900 bg-white rounded-lg text-center"
                  />
                  <span className="text-xs font-bold text-amber-300">
                    R$ (BRL)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white/10 backdrop-blur-xs p-4 rounded-xl border border-white/15">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-emerald-200 mb-1.5">
                    Montant en Euros (€)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      value={eurInput}
                      onChange={(e) => handleEurChange(e.target.value)}
                      className="w-full px-4 py-2.5 text-xl font-extrabold text-slate-900 bg-white rounded-xl focus:outline-none"
                    />
                    <span className="absolute right-4 top-3 font-bold text-slate-400">
                      EUR €
                    </span>
                  </div>
                </div>

                <div className="bg-white/10 backdrop-blur-xs p-4 rounded-xl border border-white/15">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-amber-200 mb-1.5">
                    Équivalent en Devise Locale (R$)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      value={brlInput}
                      onChange={(e) => handleBrlChange(e.target.value)}
                      className="w-full px-4 py-2.5 text-xl font-extrabold text-slate-900 bg-white rounded-xl focus:outline-none"
                    />
                    <span className="absolute right-4 top-3 font-bold text-slate-400">
                      BRL R$
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <History className="w-5 h-5 text-emerald-600" />
                    Historique Collaboratif ({allColocNames.join(', ')})
                  </h3>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Chaque modification est enregistrée en temps réel avec
                    bouton de restauration.
                  </p>
                </div>
                <span className="text-xs font-semibold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl self-start">
                  Salle : {roomCode}
                </span>
              </div>

              {historyLogs.length === 0 ? (
                <div className="text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                  <p className="text-sm font-semibold text-slate-600">
                    Aucune modification enregistrée pour le moment.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {historyLogs.map((log) => {
                    const matchedMember = membersList.find(
                      (m) => m.id === log.slot || m.name === log.actor
                    );
                    const isP2 =
                      log.slot === 'partner2' || log.actor === p2Name;
                    const isAi = log.actor?.includes('IA');
                    return (
                      <div
                        key={log.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                              isAi
                                ? 'bg-indigo-100 text-indigo-700'
                                : matchedMember
                                ? 'bg-purple-100 text-purple-800'
                                : isP2
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isAi
                              ? '🤖'
                              : matchedMember
                              ? matchedMember.emoji
                              : isP2
                              ? '👩🏽'
                              : '👨🏽'}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-slate-900">
                                {log.actor}
                              </span>
                              <span className="text-xs text-slate-400">
                                {formatTimestamp(log.timestamp)}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-700 mt-0.5">
                              {log.description}
                            </p>
                          </div>
                        </div>

                        {log.previousStateJson && (
                          <button
                            onClick={() => handleRestoreHistory(log)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer self-end sm:self-center shrink-0"
                          >
                            <Undo2 className="w-3.5 h-3.5 text-emerald-600" />
                            Restaurer
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                Références de prix sur place à Belo Horizonte
              </h3>
              <p className="text-sm text-slate-500 mb-5">
                Repères moyens constatés à Savassi et autour du campus.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    title: 'Courses (pour deux)',
                    emoji: '🛒',
                    items: [
                      {
                        label: 'Semaine économique',
                        eur: '70 – 90 €',
                        brl: `${Math.round(
                          70 * data.exchangeRate
                        )}–${Math.round(90 * data.exchangeRate)} R$`,
                      },
                      {
                        label: 'Objectif cible couple',
                        eur: '~85 €/sem',
                        brl: `~${Math.round(85 * data.exchangeRate)} R$`,
                      },
                      {
                        label: 'Semaine confortable',
                        eur: '90 – 110 €',
                        brl: `${Math.round(
                          90 * data.exchangeRate
                        )}–${Math.round(110 * data.exchangeRate)} R$`,
                      },
                    ],
                  },
                  {
                    title: 'Restaurants',
                    emoji: '🍽️',
                    items: [
                      {
                        label: 'Déjeuner simple (Prato Feito)',
                        eur: '5 – 10 €',
                        brl: `${Math.round(5 * data.exchangeRate)}–${Math.round(
                          10 * data.exchangeRate
                        )} R$`,
                      },
                      {
                        label: 'Restaurant sympa Savassi',
                        eur: '10 – 20 €',
                        brl: `${Math.round(
                          10 * data.exchangeRate
                        )}–${Math.round(20 * data.exchangeRate)} R$`,
                      },
                      {
                        label: 'Bon restaurant / Churrascaria',
                        eur: '20 – 35 €',
                        brl: `${Math.round(
                          20 * data.exchangeRate
                        )}–${Math.round(35 * data.exchangeRate)} R$`,
                      },
                    ],
                  },
                  {
                    title: 'Açaí & Caïpirinhas',
                    emoji: '🫐',
                    items: [
                      {
                        label: 'Açaí moyen (500 ml)',
                        eur: '4 – 6 €',
                        brl: `${Math.round(4 * data.exchangeRate)}–${Math.round(
                          6 * data.exchangeRate
                        )} R$`,
                      },
                      {
                        label: 'Caïpirinha bar étudiant',
                        eur: '2 – 4 €',
                        brl: `${Math.round(2 * data.exchangeRate)}–${Math.round(
                          4 * data.exchangeRate
                        )} R$`,
                      },
                      {
                        label: 'Caïpirinha Savassi',
                        eur: '4 – 7 €',
                        brl: `${Math.round(4 * data.exchangeRate)}–${Math.round(
                          7 * data.exchangeRate
                        )} R$`,
                      },
                    ],
                  },
                ].map((cat) => (
                  <div
                    key={cat.title}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80"
                  >
                    <h4 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
                      <span className="text-lg">{cat.emoji}</span>
                      {cat.title}
                    </h4>
                    <ul className="space-y-2 text-xs sm:text-sm">
                      {cat.items.map((it, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="text-slate-600">{it.label}</span>
                          <div className="text-right shrink-0">
                            <span className="font-bold text-slate-900">
                              {it.eur}
                            </span>
                            <span className="block text-[11px] text-emerald-700 font-medium">
                              {it.brl}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ===================================================================== */}
      {/* TIROIR LATÉRAL CHAT COPILOTE IA (GEMINI)                              */}
      {/* ===================================================================== */}
      {isAiDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="p-4 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">
                    TRAVEL BUDGETIZER • Copilote IA
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    Connecté en tant que <strong>{activeActorName}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAiDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {typeof __firebase_config === 'undefined' && (
              <div className="p-3 bg-amber-50 border-b border-amber-200 text-xs">
                {data.geminiApiKey ? (
                  <div className="flex items-center justify-between text-emerald-800 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                      Clé API Gemini active pour le groupe
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitBudgetChange(
                          { ...data, geminiApiKey: '' },
                          'Supprimé la clé API Gemini'
                        )
                      }
                      className="text-rose-600 hover:underline cursor-pointer"
                    >
                      Effacer
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSaveGeminiKey} className="space-y-1.5">
                    <p className="text-amber-900 font-semibold">
                      Clé API Google AI Studio (gratuite sur
                      aistudio.google.com/apikey) :
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="password"
                        value={geminiKeyInput}
                        onChange={(e) => setGeminiKeyInput(e.target.value)}
                        placeholder="Colle AIzaSy..."
                        className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg cursor-pointer"
                      >
                        Activer
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div className="p-3 bg-slate-50 border-b border-slate-200 flex gap-1.5 overflow-x-auto no-scrollbar">
              {[
                'Ajoute 4 jours à Florianópolis en avril',
                'Noa ne vient pas sur Ilha Grande',
                'Active la Bolivie (coût abordable)',
                'Passe les courses de Noa à 220 €/mois',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => handleAskAI(null, suggestion)}
                  disabled={aiLoading}
                  className="text-[11px] font-semibold bg-white hover:bg-emerald-50 text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-lg whitespace-nowrap transition cursor-pointer shrink-0"
                >
                  ✨ {suggestion}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
              {aiMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-emerald-700 text-white rounded-br-xs'
                        : 'bg-white text-slate-800 border border-slate-200 shadow-xs rounded-bl-xs'
                    }`}
                  >
                    {msg.text}
                    {msg.actionsApplied && (
                      <div className="mt-2 pt-2 border-t border-emerald-100 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Budgets mis à jour & synchronisés !
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {aiLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-2xl px-4 py-3 w-fit">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  L&apos;IA chiffre et met à jour vos budgets...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => handleAskAI(e)}
              className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
            >
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ex: Ajoute 5 jours à Lisbonne ou Salvador..."
                className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={aiLoading || !aiPrompt.trim()}
                className="p-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
