import React, { useState, useEffect } from "react";
import { initializeApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  signInWithCustomToken,
} from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  orderBy,
} from "firebase/firestore";
import {
  BookOpen,
  User,
  Hash,
  GraduationCap,
  Save,
  Trash2,
  Search,
  FileText,
  CheckCircle,
  ClipboardList,
  Library,
  PenTool,
  X,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Calculator,
  CalendarDays,
  MapPin,
  Clock,
  Building,
  CalendarRange,
  Users,
  UserCheck,
  UserX,
  Plus,
} from "lucide-react";

// --- CONFIGURAZIONE FIREBASE ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Inizializzazione con Long Polling per stabilità connessione
const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
});

const appId = typeof __app_id !== "undefined" ? __app_id : "default-app-id";

export default function App() {
  const [user, setUser] = useState(null);

  // STATI DATI PRINCIPALI
  const [records, setRecords] = useState([]); // Voti verbalizzati
  const [sessions, setSessions] = useState([]); // Appelli creati

  // STATI GESTIONE PRENOTAZIONI (MODAL)
  const [selectedSession, setSelectedSession] = useState(null); // Appello correntemente aperto
  const [bookings, setBookings] = useState([]); // Studenti prenotati per l'appello aperto
  const [bookingForm, setBookingForm] = useState({
    studentName: "",
    studentId: "",
  }); // Form aggiunta studente

  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  // NAVIGAZIONE TAB
  const [activeTab, setActiveTab] = useState("Esame");

  // UI UTILS
  const [expandedRows, setExpandedRows] = useState({});
  const [notification, setNotification] = useState(null);

  // LOGICA COLLEGAMENTO ESAMI (Media automatica)
  const [partialMatch, setPartialMatch] = useState(null);
  const [currentPartGrade, setCurrentPartGrade] = useState("");

  // FORM DATI: VERBALIZZAZIONE
  const [formData, setFormData] = useState({
    studentName: "",
    studentId: "",
    subject: "",
    type: "Esame",
    grade: "",
    laude: false,
    date: new Date().toISOString().split("T")[0],
  });
  const [questionsText, setQuestionsText] = useState("");

  // FORM DATI: NUOVO APPELLO
  const [sessionForm, setSessionForm] = useState({
    subject: "",
    professor: "",
    date: "",
    time: "",
    location: "",
    room: "",
    bookingStart: "",
    bookingEnd: "",
  });

  // --- 1. AUTENTICAZIONE ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (
          typeof __initial_auth_token !== "undefined" &&
          __initial_auth_token
        ) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Errore auth:", error);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // --- 2. GESTIONE DATI (Lettura Voti e Appelli) ---
  useEffect(() => {
    if (!user) return;

    // A. Leggi Voti
    const qRecords = query(
      collection(db, "artifacts", appId, "users", user.uid, "exam_records")
    );
    const unsubRecords = onSnapshot(
      qRecords,
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        data.sort((a, b) => new Date(b.date) - new Date(a.date));
        setRecords(data);
        setLoading(false);
      },
      (error) => {
        console.error("Errore caricamento voti:", error);
        setLoading(false);
      }
    );

    // B. Leggi Appelli
    const qSessions = query(
      collection(db, "artifacts", appId, "users", user.uid, "exam_sessions")
    );
    const unsubSessions = onSnapshot(
      qSessions,
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        data.sort((a, b) => new Date(a.date) - new Date(b.date)); // Ordina per data appello
        setSessions(data);
      },
      (error) => {
        console.error("Errore caricamento appelli:", error);
      }
    );

    return () => {
      unsubRecords();
      unsubSessions();
    };
  }, [user]);

  // --- 3. GESTIONE PRENOTAZIONI (Lettura studenti prenotati) ---
  useEffect(() => {
    if (!user || !selectedSession) {
      setBookings([]); // Pulisci se chiudi il modal
      return;
    }

    // Query per prendere SOLO le prenotazioni dell'appello selezionato
    const qBookings = query(
      collection(db, "artifacts", appId, "users", user.uid, "exam_bookings"),
      where("sessionId", "==", selectedSession.id)
    );

    const unsubscribe = onSnapshot(
      qBookings,
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        // Ordina alfabeticamente per nome
        data.sort((a, b) => a.studentName.localeCompare(b.studentName));
        setBookings(data);
      },
      (error) => {
        console.error("Errore caricamento prenotazioni:", error);
      }
    );

    return () => unsubscribe();
  }, [user, selectedSession]);

  // --- 4. LOGICHE UI AUTOMATICHE ---

  // A. Rilevamento Prova in Itinere (quando si digita la matricola)
  useEffect(() => {
    if (activeTab === "Esame" && formData.studentId.length >= 3) {
      const match = records.find(
        (r) =>
          r.type === "Prova in Itinere" && r.studentId === formData.studentId
      );
      if (match) {
        setPartialMatch(match);
        // Precompila nome se vuoto
        if (!formData.studentName)
          setFormData((prev) => ({ ...prev, studentName: match.studentName }));
      } else {
        setPartialMatch(null);
        setCurrentPartGrade("");
      }
    } else {
      setPartialMatch(null);
      setCurrentPartGrade("");
    }
  }, [formData.studentId, activeTab, records]);

  // B. Calcolo Media Automatica
  useEffect(() => {
    if (activeTab === "Esame" && partialMatch && currentPartGrade) {
      const pG = parseFloat(partialMatch.grade);
      const cG = parseFloat(currentPartGrade);
      if (!isNaN(pG) && !isNaN(cG)) {
        const avg = Math.round((pG + cG) / 2);
        setFormData((prev) => ({ ...prev, grade: avg > 30 ? 30 : avg }));
      }
    }
  }, [currentPartGrade, partialMatch, activeTab]);

  // C. Reset al cambio Tab
  useEffect(() => {
    if (activeTab !== "Appelli") {
      setFormData((prev) => ({ ...prev, type: activeTab }));
    }
    setQuestionsText("");
    setFilter("");
    setPartialMatch(null);
    setCurrentPartGrade("");
  }, [activeTab]);

  // --- HANDLERS (Funzioni di salvataggio/modifica) ---

  const showNotification = (msg) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSessionChange = (e) => {
    const { name, value } = e.target;
    setSessionForm((prev) => ({ ...prev, [name]: value }));
  };

  // 1. Salva Voto (Esame o Prova)
  const handleSubmitRecord = async (e) => {
    e.preventDefault();
    if (!user) return;
    if (!formData.studentName || !formData.studentId || !formData.grade) {
      showNotification("Compila i campi obbligatori!");
      return;
    }
    const questionsArray = questionsText
      .split("\n")
      .map((q) => q.trim())
      .filter((q) => q.length > 0);

    try {
      await addDoc(
        collection(db, "artifacts", appId, "users", user.uid, "exam_records"),
        {
          ...formData,
          questions: questionsArray,
          type: activeTab,
          createdAt: serverTimestamp(),
        }
      );
      showNotification("Registrazione completata!");
      // Reset form
      setFormData((prev) => ({
        ...prev,
        studentName: "",
        studentId: "",
        grade: "",
        laude: false,
      }));
      setQuestionsText("");
      setCurrentPartGrade("");
      setPartialMatch(null);
    } catch (error) {
      console.error(error);
      showNotification("Errore nel salvataggio.");
    }
  };

  // 2. Salva Nuovo Appello
  const handleSubmitSession = async (e) => {
    e.preventDefault();
    if (!user) return;
    if (!sessionForm.subject || !sessionForm.date || !sessionForm.location) {
      showNotification("Materia, Data e Sede sono obbligatori.");
      return;
    }
    try {
      await addDoc(
        collection(db, "artifacts", appId, "users", user.uid, "exam_sessions"),
        {
          ...sessionForm,
          createdAt: serverTimestamp(),
        }
      );
      showNotification("Appello creato!");
      setSessionForm({
        subject: "",
        professor: "",
        date: "",
        time: "",
        location: "",
        room: "",
        bookingStart: "",
        bookingEnd: "",
      });
    } catch (error) {
      console.error(error);
      showNotification("Errore creazione appello.");
    }
  };

  // 3. Aggiungi Studente Prenotato (Nel Modal)
  const handleAddBooking = async (e) => {
    e.preventDefault();
    if (!user || !selectedSession) return;
    if (!bookingForm.studentName || !bookingForm.studentId) return;

    try {
      await addDoc(
        collection(db, "artifacts", appId, "users", user.uid, "exam_bookings"),
        {
          sessionId: selectedSession.id,
          studentName: bookingForm.studentName,
          studentId: bookingForm.studentId,
          status: "booked", // Stati: 'booked' (default), 'present', 'absent'
          createdAt: serverTimestamp(),
        }
      );
      setBookingForm({ studentName: "", studentId: "" });
      showNotification("Studente aggiunto.");
    } catch (error) {
      console.error(error);
    }
  };

  // 4. Aggiorna Stato Presenza (P/A)
  const updateBookingStatus = async (bookingId, newStatus) => {
    try {
      await updateDoc(
        doc(
          db,
          "artifacts",
          appId,
          "users",
          user.uid,
          "exam_bookings",
          bookingId
        ),
        {
          status: newStatus,
        }
      );
    } catch (error) {
      console.error(error);
    }
  };

  // 5. Elimina (Generico)
  const handleDelete = async (collectionName, id) => {
    if (!user) return;
    if (confirm("Sei sicuro di voler eliminare questo elemento?")) {
      try {
        await deleteDoc(
          doc(db, "artifacts", appId, "users", user.uid, collectionName, id)
        );
        showNotification("Elemento eliminato.");
      } catch (error) {
        console.error(error);
      }
    }
  };

  // --- FILTRI E UTILS ---
  const filteredRecords = records.filter(
    (r) =>
      r.type === activeTab &&
      (r.studentName.toLowerCase().includes(filter.toLowerCase()) ||
        r.studentId.includes(filter) ||
        r.subject.toLowerCase().includes(filter.toLowerCase()))
  );

  const calculateAverage = () => {
    const validGrades = filteredRecords
      .map((r) => parseInt(r.grade))
      .filter((g) => !isNaN(g));
    if (validGrades.length === 0) return 0;
    return (
      validGrades.reduce((a, b) => a + b, 0) / validGrades.length
    ).toFixed(1);
  };

  // Copia negli appunti
  const copyToClipboard = () => {
    let textToCopy = "";
    if (activeTab === "Appelli") {
      textToCopy = sessions
        .map(
          (s) =>
            `${s.date}\t${s.time}\t${s.subject}\t${s.location} (${s.room})\t${s.professor}`
        )
        .join("\n");
    } else {
      textToCopy = filteredRecords
        .map(
          (r) =>
            `${r.date}\t${r.studentId}\t${r.studentName}\t${r.grade}${
              r.laude ? "L" : ""
            }`
        )
        .join("\n");
    }

    const ta = document.createElement("textarea");
    ta.value = textToCopy;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showNotification("Copiato!");
    } catch (err) {
      console.error(err);
    }
    document.body.removeChild(ta);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans relative">
      {/* HEADER */}
      <header className="bg-blue-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-6 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-lg">
              <GraduationCap size={32} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">UniRegister</h1>
              <p className="text-blue-200 text-sm">
                Portale Verbalizzazione & Appelli
              </p>
            </div>
          </div>

          <div className="flex gap-4 text-sm bg-blue-800/50 py-2 px-4 rounded-full">
            {activeTab === "Appelli" ? (
              <span>
                Appelli Attivi: <strong>{sessions.length}</strong>
              </span>
            ) : (
              <>
                <span>
                  Registrati: <strong>{filteredRecords.length}</strong>
                </span>
                <span className="opacity-50">|</span>
                <span>
                  Media Voti: <strong>{calculateAverage()}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* TABS NAVIGAZIONE */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 overflow-x-auto">
          <div className="flex space-x-8 min-w-max">
            <button
              onClick={() => setActiveTab("Esame")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === "Esame"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <Library size={18} /> Verbalizzazione Esami
            </button>
            <button
              onClick={() => setActiveTab("Prova in Itinere")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === "Prova in Itinere"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <PenTool size={18} /> Prove in Itinere
            </button>
            <button
              onClick={() => setActiveTab("Appelli")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === "Appelli"
                  ? "border-teal-600 text-teal-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <CalendarDays size={18} /> Gestione Appelli
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* COLONNA SINISTRA: INPUT FORMS */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 sticky top-24">
            <h2
              className={`text-lg font-semibold mb-4 flex items-center gap-2 ${
                activeTab === "Esame"
                  ? "text-blue-700"
                  : activeTab === "Prova in Itinere"
                  ? "text-indigo-700"
                  : "text-teal-700"
              }`}
            >
              {activeTab === "Appelli" ? (
                <CalendarDays size={20} />
              ) : (
                <FileText size={20} />
              )}
              {activeTab === "Appelli"
                ? "Crea Nuovo Appello"
                : `Nuovo ${activeTab}`}
            </h2>

            {activeTab === "Appelli" ? (
              // FORM NUOVO APPELLO
              <form onSubmit={handleSubmitSession} className="space-y-4">
                <div className="space-y-3">
                  <input
                    type="text"
                    name="subject"
                    placeholder="Materia (es. Fisica)"
                    value={sessionForm.subject}
                    onChange={handleSessionChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                  <input
                    type="text"
                    name="professor"
                    placeholder="Docente (es. Prof. Rossi)"
                    value={sessionForm.professor}
                    onChange={handleSessionChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 bg-teal-50 p-3 rounded-lg border border-teal-100">
                  <div className="col-span-2 text-xs font-bold text-teal-800 flex items-center gap-1">
                    <Clock size={12} /> QUANDO
                  </div>
                  <input
                    type="date"
                    name="date"
                    value={sessionForm.date}
                    onChange={handleSessionChange}
                    className="w-full px-2 py-1.5 border border-teal-200 rounded text-sm focus:ring-1 focus:ring-teal-500"
                  />
                  <input
                    type="time"
                    name="time"
                    value={sessionForm.time}
                    onChange={handleSessionChange}
                    className="w-full px-2 py-1.5 border border-teal-200 rounded text-sm focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <Building
                      className="absolute left-2.5 top-2.5 text-slate-400"
                      size={14}
                    />
                    <input
                      type="text"
                      name="location"
                      placeholder="Sede"
                      value={sessionForm.location}
                      onChange={handleSessionChange}
                      className="w-full pl-8 pr-2 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                  <div className="relative">
                    <MapPin
                      className="absolute left-2.5 top-2.5 text-slate-400"
                      size={14}
                    />
                    <input
                      type="text"
                      name="room"
                      placeholder="Aula"
                      value={sessionForm.room}
                      onChange={handleSessionChange}
                      className="w-full pl-8 pr-2 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-3">
                  <label className="block text-xs font-medium text-slate-500 mb-2 flex items-center gap-1">
                    <CalendarRange size={14} /> Periodo Prenotazioni
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="date"
                      name="bookingStart"
                      value={sessionForm.bookingStart}
                      onChange={handleSessionChange}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded text-sm focus:ring-1 focus:ring-teal-500"
                    />
                    <input
                      type="date"
                      name="bookingEnd"
                      value={sessionForm.bookingEnd}
                      onChange={handleSessionChange}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded text-sm focus:ring-1 focus:ring-teal-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full bg-teal-600 hover:bg-teal-700 text-white py-2.5 rounded-lg font-medium flex items-center justify-center gap-2 shadow-sm mt-4"
                >
                  <Save size={18} /> Salva Appello
                </button>
              </form>
            ) : (
              // FORM VERBALIZZAZIONE (ESAME/PROVA)
              <form onSubmit={handleSubmitRecord} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    name="subject"
                    placeholder="Materia"
                    value={formData.subject}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <input
                    type="date"
                    name="date"
                    value={formData.date}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="space-y-3">
                  <div className="relative">
                    <User
                      className="absolute left-3 top-2.5 text-slate-400"
                      size={16}
                    />
                    <input
                      type="text"
                      name="studentName"
                      placeholder="Nome Cognome"
                      value={formData.studentName}
                      onChange={handleInputChange}
                      className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div className="relative">
                    <Hash
                      className="absolute left-3 top-2.5 text-slate-400"
                      size={16}
                    />
                    <input
                      type="text"
                      name="studentId"
                      placeholder="Matricola"
                      value={formData.studentId}
                      onChange={handleInputChange}
                      className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                    />
                  </div>
                </div>

                {/* Notifica Prova in Itinere Trovata */}
                {partialMatch && activeTab === "Esame" && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-start gap-2 mb-2">
                      <AlertCircle
                        className="text-amber-600 shrink-0 mt-0.5"
                        size={18}
                      />
                      <div>
                        <p className="text-sm font-semibold text-amber-800">
                          Prova in Itinere Trovata
                        </p>
                        <p className="text-xs text-amber-700">
                          Voto:{" "}
                          <b>
                            {partialMatch.grade}
                            {partialMatch.laude ? "L" : ""}
                          </b>{" "}
                          (
                          {new Date(partialMatch.date).toLocaleDateString(
                            "it-IT"
                          )}
                          )
                        </p>
                      </div>
                    </div>
                    <div className="mt-2">
                      <label className="block text-xs font-medium text-amber-800 mb-1">
                        Voto Esame Odierno (per media)
                      </label>
                      <div className="relative">
                        <Calculator
                          className="absolute left-3 top-2.5 text-amber-500"
                          size={16}
                        />
                        <input
                          type="number"
                          value={currentPartGrade}
                          onChange={(e) => setCurrentPartGrade(e.target.value)}
                          placeholder="Voto..."
                          className="w-full pl-9 pr-3 py-2 border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Box Domande (Solo Esame) */}
                {activeTab === "Esame" && (
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <label className="block text-xs font-medium text-slate-500 mb-2 flex items-center gap-1">
                      <HelpCircle size={14} /> Domande Esame (Una per riga)
                    </label>
                    <textarea
                      placeholder="Scrivi qui le domande..."
                      value={questionsText}
                      onChange={(e) => setQuestionsText(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none min-h-[80px] resize-y"
                    />
                  </div>
                )}

                <div className="flex gap-3 items-end">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {partialMatch && currentPartGrade
                        ? "Voto Finale (Media)"
                        : "Voto Finale"}
                    </label>
                    <input
                      type="number"
                      name="grade"
                      placeholder="18-30"
                      min="0"
                      max="31"
                      value={formData.grade}
                      onChange={handleInputChange}
                      className={`w-full px-3 py-2 border rounded-lg focus:ring-2 outline-none text-lg font-bold ${
                        partialMatch && currentPartGrade
                          ? "border-amber-400 bg-amber-50 text-amber-900"
                          : "border-slate-300"
                      }`}
                    />
                  </div>
                  <div className="pb-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        name="laude"
                        checked={formData.laude}
                        onChange={handleInputChange}
                        className="w-4 h-4 text-blue-600 rounded"
                      />
                      <span className="text-sm font-medium text-slate-600">
                        Lode
                      </span>
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  className={`w-full text-white py-2.5 rounded-lg font-medium flex items-center justify-center gap-2 shadow-sm ${
                    activeTab === "Esame"
                      ? "bg-blue-600 hover:bg-blue-700"
                      : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  <Save size={18} /> Registra{" "}
                  {activeTab === "Esame" ? "Voto" : "Prova"}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* COLONNA DESTRA: LISTE E TABELLE */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col sm:flex-row gap-4 justify-between items-center">
            <div className="relative w-full sm:w-64">
              <Search
                className="absolute left-3 top-2.5 text-slate-400"
                size={18}
              />
              <input
                type="text"
                placeholder="Cerca..."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-400"
              />
            </div>
            <button
              onClick={copyToClipboard}
              className="flex items-center gap-2 text-sm text-slate-600 hover:text-blue-700 font-medium px-4 py-2 rounded-lg hover:bg-blue-50 transition-colors border border-transparent hover:border-blue-100"
            >
              <ClipboardList size={18} /> Copia Tabella
            </button>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-slate-400">
                Caricamento...
              </div>
            ) : activeTab === "Appelli" ? (
              // === TABELLA APPELLI ===
              sessions.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  Nessun appello programmato.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-teal-50 border-b border-teal-100 text-teal-700 uppercase text-xs">
                      <tr>
                        <th className="px-6 py-3 font-semibold">Data & Ora</th>
                        <th className="px-6 py-3 font-semibold">
                          Materia & Info
                        </th>
                        <th className="px-6 py-3 font-semibold">Luogo</th>
                        <th className="px-6 py-3 text-right">Gestione</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sessions
                        .filter((s) =>
                          s.subject.toLowerCase().includes(filter.toLowerCase())
                        )
                        .map((session) => (
                          <tr
                            key={session.id}
                            className="hover:bg-slate-50 group"
                          >
                            <td className="px-6 py-4">
                              <div className="font-bold text-slate-800 flex items-center gap-2">
                                <CalendarDays
                                  size={16}
                                  className="text-teal-500"
                                />
                                {new Date(session.date).toLocaleDateString(
                                  "it-IT"
                                )}
                              </div>
                              <div className="text-xs text-slate-500 pl-6 mt-1 flex items-center gap-1">
                                <Clock size={12} /> {session.time}
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="font-medium text-slate-900">
                                {session.subject}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                {session.professor}
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="text-slate-700">
                                {session.location}
                              </div>
                              <div className="text-xs text-slate-500 bg-slate-100 inline-block px-1.5 py-0.5 rounded mt-1">
                                Aula {session.room}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                {/* BOTTONE APERTURA PRENOTAZIONI - RESO PIU VISIBILE */}
                                <button
                                  onClick={() => setSelectedSession(session)}
                                  className="flex items-center gap-2 text-teal-700 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded-lg transition-colors border border-teal-200 text-xs font-bold uppercase tracking-wider"
                                  title="Gestisci Prenotazioni"
                                >
                                  <Users size={16} /> Studenti
                                </button>
                                <button
                                  onClick={() =>
                                    handleDelete("exam_sessions", session.id)
                                  }
                                  className="text-slate-300 hover:text-red-600 p-2 rounded-lg hover:bg-red-50 opacity-0 group-hover:opacity-100"
                                >
                                  <Trash2 size={18} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : // === TABELLA VOTI (ESAMI/PROVE) ===
            filteredRecords.length === 0 ? (
              <div className="p-12 text-center text-slate-500">
                Nessuna registrazione.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-xs">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Data</th>
                      <th className="px-6 py-3 font-semibold">Studente</th>
                      <th className="px-6 py-3 font-semibold">Materia</th>
                      <th className="px-6 py-3 font-semibold text-center">
                        Voto
                      </th>
                      <th className="px-6 py-3 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecords.map((record) => (
                      <React.Fragment key={record.id}>
                        <tr className="hover:bg-slate-50 group">
                          <td className="px-6 py-4 whitespace-nowrap text-slate-500 align-top">
                            {new Date(record.date).toLocaleDateString("it-IT")}
                          </td>
                          <td className="px-6 py-4 align-top">
                            <div className="font-medium text-slate-800">
                              {record.studentName}
                            </div>
                            <div className="text-xs text-slate-500 font-mono bg-slate-100 inline-block px-1.5 py-0.5 rounded mt-1">
                              {record.studentId}
                            </div>
                            {record.questions &&
                              record.questions.length > 0 && (
                                <button
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [record.id]: !prev[record.id],
                                    }))
                                  }
                                  className="flex items-center gap-1 text-xs text-blue-600 mt-2 hover:underline focus:outline-none"
                                >
                                  {expandedRows[record.id] ? (
                                    <ChevronUp size={12} />
                                  ) : (
                                    <ChevronDown size={12} />
                                  )}{" "}
                                  {expandedRows[record.id]
                                    ? "Nascondi"
                                    : "Vedi domande"}
                                </button>
                              )}
                          </td>
                          <td className="px-6 py-4 text-slate-600 font-medium align-top">
                            {record.subject}
                          </td>
                          <td className="px-6 py-4 text-center align-top">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full font-bold text-sm ${
                                parseInt(record.grade) >= 18
                                  ? "bg-green-100 text-green-700"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {record.grade}
                              {record.laude && (
                                <span className="text-xs ml-0.5 uppercase">
                                  L
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right align-top">
                            <button
                              onClick={() =>
                                handleDelete("exam_records", record.id)
                              }
                              className="text-slate-300 hover:text-red-600 p-2 rounded-lg hover:bg-red-50 opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 size={18} />
                            </button>
                          </td>
                        </tr>
                        {expandedRows[record.id] &&
                          record.questions &&
                          record.questions.length > 0 && (
                            <tr className="bg-blue-50/30">
                              <td
                                colSpan="5"
                                className="px-6 py-4 border-b border-slate-100"
                              >
                                <ul className="list-disc list-inside space-y-1 ml-4">
                                  {record.questions.map((q, idx) => (
                                    <li
                                      key={idx}
                                      className="text-slate-700 text-xs"
                                    >
                                      {q}
                                    </li>
                                  ))}
                                </ul>
                              </td>
                            </tr>
                          )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* --- MODAL GESTIONE PRENOTAZIONI & APPELLO --- */}
      {selectedSession && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-start bg-slate-50 rounded-t-xl">
              <div>
                <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <Users className="text-teal-600" /> Registro Prenotazioni
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Appello di <b>{selectedSession.subject}</b> del{" "}
                  {new Date(selectedSession.date).toLocaleDateString("it-IT")}
                </p>
              </div>
              <button
                onClick={() => setSelectedSession(null)}
                className="p-2 hover:bg-slate-200 rounded-full transition-colors"
              >
                <X size={20} className="text-slate-500" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 bg-white">
              {/* Box Aggiunta Studente */}
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-6 flex flex-col sm:flex-row gap-4 items-end">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                    Studente
                  </label>
                  <input
                    type="text"
                    placeholder="Nome Cognome"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 outline-none"
                    value={bookingForm.studentName}
                    onChange={(e) =>
                      setBookingForm((prev) => ({
                        ...prev,
                        studentName: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="w-full sm:w-40">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                    Matricola
                  </label>
                  <input
                    type="text"
                    placeholder="123456"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 outline-none font-mono"
                    value={bookingForm.studentId}
                    onChange={(e) =>
                      setBookingForm((prev) => ({
                        ...prev,
                        studentId: e.target.value,
                      }))
                    }
                  />
                </div>
                <button
                  onClick={handleAddBooking}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors mb-[1px]"
                >
                  Aggiungi
                </button>
              </div>

              {/* Statistiche */}
              <div className="flex flex-wrap gap-3 mb-4 text-xs font-medium uppercase tracking-wide text-slate-500">
                <div className="px-3 py-1 bg-slate-100 rounded-full">
                  Totale:{" "}
                  <span className="text-slate-800 font-bold ml-1">
                    {bookings.length}
                  </span>
                </div>
                <div className="px-3 py-1 bg-green-50 rounded-full text-green-700">
                  Presenti:{" "}
                  <span className="font-bold ml-1">
                    {bookings.filter((b) => b.status === "present").length}
                  </span>
                </div>
                <div className="px-3 py-1 bg-red-50 rounded-full text-red-700">
                  Assenti:{" "}
                  <span className="font-bold ml-1">
                    {bookings.filter((b) => b.status === "absent").length}
                  </span>
                </div>
              </div>

              {/* Tabella Studenti */}
              {bookings.length === 0 ? (
                <div className="text-center py-12 text-slate-400 border-2 border-dashed border-slate-100 rounded-xl bg-slate-50/50">
                  <Users size={32} className="mx-auto mb-2 opacity-50" />
                  <p>Nessuno studente prenotato per questo appello.</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-xs border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-bold w-1/2">Studente</th>
                        <th className="px-4 py-3 font-bold text-center w-1/4">
                          Stato Presenza
                        </th>
                        <th className="px-4 py-3 font-bold text-right w-1/4">
                          Azioni
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bookings.map((booking) => (
                        <tr
                          key={booking.id}
                          className="hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-4 py-3 align-middle">
                            <div className="font-semibold text-slate-800">
                              {booking.studentName}
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {booking.studentId}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle text-center">
                            <div className="inline-flex bg-slate-100 p-1 rounded-lg">
                              <button
                                onClick={() =>
                                  updateBookingStatus(booking.id, "present")
                                }
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                  booking.status === "present"
                                    ? "bg-green-500 text-white shadow-sm"
                                    : "text-slate-400 hover:text-slate-600 hover:bg-slate-200"
                                }`}
                              >
                                <UserCheck size={14} /> P
                              </button>
                              <button
                                onClick={() =>
                                  updateBookingStatus(booking.id, "absent")
                                }
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                  booking.status === "absent"
                                    ? "bg-red-500 text-white shadow-sm"
                                    : "text-slate-400 hover:text-slate-600 hover:bg-slate-200"
                                }`}
                              >
                                <UserX size={14} /> A
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle text-right">
                            <button
                              onClick={() =>
                                deleteDoc(
                                  doc(
                                    db,
                                    "artifacts",
                                    appId,
                                    "users",
                                    user.uid,
                                    "exam_bookings",
                                    booking.id
                                  )
                                )
                              }
                              className="text-slate-300 hover:text-red-500 p-2 rounded hover:bg-red-50 transition-colors"
                              title="Rimuovi prenotazione"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NOTIFICHE TOAST */}
      {notification && (
        <div className="fixed bottom-4 right-4 bg-slate-800 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 z-[60]">
          <CheckCircle className="text-green-400" size={20} />
          <p className="font-medium text-sm">{notification}</p>
        </div>
      )}
    </div>
  );
}
