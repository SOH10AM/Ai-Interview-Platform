import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { interviewChat, endSession as endSessionAPI } from '../services/api';
import { Send, Clock, User, Mic, MicOff, AlertCircle, ShieldAlert, Monitor, Video, Code2, Play, Terminal, Zap, ShieldCheck } from 'lucide-react';
import Editor from '@monaco-editor/react';
import { sendAlert } from '../services/api';

// faceapi is loaded via index.html CDN
const faceapi = window.faceapi;
const tf = faceapi?.tf;

const InterviewChat = () => {
    const navigate = useNavigate();
    const videoRef = useRef(null);
    const [messages, setMessages] = useState([]);
    const [inputText, setInputText] = useState('');
    const [timeLeft, setTimeLeft] = useState(0);
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(false);
    const [isCodingMode, setIsCodingMode] = useState(false);
    const [code, setCode] = useState('');
    const [codingTopic, setCodingTopic] = useState('');
    const [language, setLanguage] = useState('javascript');

    const [showAlert, setShowAlert] = useState(false);
    const [alertMsg, setAlertMsg] = useState('');
    const [isListening, setIsListening] = useState(false);
    const [isAutoListen, setIsAutoListen] = useState(true); 
    const [interimSpeech, setInterimSpeech] = useState('');
    const recognitionRef = useRef(null);
    const chatEndRef = useRef(null);
    const sessionRef = useRef(null);
    const emotionHistory = useRef({
        neutral: 0, happy: 0, sad: 0, angry: 0, fearful: 0, disgusted: 0, surprised: 0
    });
    const [currentEmotion, setCurrentEmotion] = useState('Initializing...');
    const [personalityPulse, setPersonalityPulse] = useState('Stable');

    const speakText = (text) => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.0;
            utterance.pitch = 1.0;
            
            utterance.onend = () => {
                if (isAutoListen) {
                    setTimeout(() => startListening(), 500); 
                }
            };

            window.speechSynthesis.speak(utterance);
        }
    };

    const startListening = () => {
        if (isListening) return;
        
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) return alert("Speech recognition not supported in this browser.");

        recognitionRef.current = new SpeechRecognition();
        recognitionRef.current.continuous = true;
        recognitionRef.current.interimResults = true;
        recognitionRef.current.lang = 'en-IN';

        recognitionRef.current.onstart = () => setIsListening(true);
        recognitionRef.current.onend = () => setIsListening(false);
        recognitionRef.current.onerror = (event) => {
            console.error("Speech Recognition Error", event);
            setIsListening(false);
        };

        recognitionRef.current.onresult = (event) => {
            let currentFinalTranscript = '';
            let currentInterimTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    currentFinalTranscript += transcript;
                } else {
                    currentInterimTranscript += transcript;
                }
            }

            if (currentFinalTranscript) {
                setInterimSpeech('');
                setInputText(prev => {
                    const base = prev.trim();
                    return base ? `${base} ${currentFinalTranscript.trim()}` : currentFinalTranscript.trim();
                });
            } else {
                setInterimSpeech(currentInterimTranscript);
            }
        };

        recognitionRef.current.start();
    };

    const stopListening = () => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
            setInterimSpeech('');
        }
    };

    const lastAlertTime = useRef({});
    const triggerAlert = (msg) => {
        const now = Date.now();
        // Prevent spamming the same alert more than once every 5 seconds
        if (lastAlertTime.current[msg] && (now - lastAlertTime.current[msg] < 5000)) {
            return;
        }
        lastAlertTime.current[msg] = now;

        setAlertMsg(msg);
        setShowAlert(true);
        setTimeout(() => setShowAlert(false), 4000);
        const currentSessionId = sessionRef.current?._id || session?._id;
        if (currentSessionId) {
            sendAlert({ interviewId: currentSessionId, message: msg });
        }
    };

    useEffect(() => {
        const interviewData = localStorage.getItem('currentInterview');
        if (!interviewData) return navigate('/dashboard');

        const parsed = JSON.parse(interviewData);
        setSession(parsed.session);
        sessionRef.current = parsed.session;
        setTimeLeft(parsed.session.duration * 60);
        setMessages([{ role: 'assistant', content: parsed.firstQuestion }]);
        speakText(parsed.firstQuestion);

        let faceModel = null;
        let objectModel = null;
        let detectionInterval = null;

        const initProctoring = async () => {
            // 1. Initialize Camera First
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.onloadedmetadata = () => videoRef.current.play();
                }
            } catch (err) {
                console.error("Camera Access Error:", err);
                triggerAlert('Security Alert: Please allow camera access!');
            }

            // 2. Start Detection Loop
            detectionInterval = setInterval(async () => {
                if (!videoRef.current || !videoRef.current.srcObject) return;

                // Only run inference if face-api is loaded AND models are ready
                const isReady = faceapi && 
                                faceapi.nets.tinyFaceDetector.params && 
                                faceapi.nets.faceLandmark68Net.params && 
                                faceapi.nets.faceExpressionNet.params;

                if (videoRef.current.readyState === 4 && isReady) {
                    try {
                        const detections = await faceapi.detectAllFaces(
                            videoRef.current,
                            new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 })
                        ).withFaceLandmarks().withFaceExpressions();

                        if (!detections || detections.length === 0) {
                            triggerAlert('Security Alert: No face detected!');
                            setPersonalityPulse('Distracted');
                            emotionHistory.current['distracted'] = (emotionHistory.current['distracted'] || 0) + 1;
                        } else {
                            const det = detections[0];
                            const landmarks = det.landmarks;
                            let isLookingAway = false;
                            if (landmarks) {
                                const nose = landmarks.getNose()[0];
                                const leftEye = landmarks.getLeftEye()[0];
                                const rightEye = landmarks.getRightEye()[0];
                                const eyeCenter = (leftEye.x + rightEye.x) / 2;
                                const lookOffset = Math.abs(nose.x - eyeCenter);
                                if (lookOffset > 22) {
                                    triggerAlert('Security Alert: Please look directly at the screen!');
                                    setPersonalityPulse('Looking Away');
                                    emotionHistory.current['lookingAway'] = (emotionHistory.current['lookingAway'] || 0) + 1;
                                    isLookingAway = true;
                                }
                            }

                            const expressions = det.expressions;
                            if (expressions && !isLookingAway) {
                                const dominant = Object.keys(expressions).reduce((a, b) => expressions[a] > expressions[b] ? a : b);
                                setCurrentEmotion(dominant.charAt(0).toUpperCase() + dominant.slice(1));
                                emotionHistory.current[dominant] = (emotionHistory.current[dominant] || 0) + 1;
                                
                                if (dominant === 'fearful' || dominant === 'sad') setPersonalityPulse('Anxious');
                                else if (dominant === 'happy') setPersonalityPulse('Confident');
                                else if (dominant === 'surprised') setPersonalityPulse('Engaged');
                                else if (dominant === 'neutral') setPersonalityPulse('Focused');
                                else if (dominant === 'angry') setPersonalityPulse('Intense');
                                else setPersonalityPulse('Stable');
                            }
                        }
                    } catch (e) { /* Silent fail to avoid loop crash */ }
                }
            }, 1000);

            // 3. Load Face-API Models from CDN to avoid missing local file errors
            if (faceapi) {
                try {
                    // Using a much more reliable CDN for weights (vladmandic fork)
                    const MODEL_URL = 'https://vladmandic.github.io/face-api/model/';
                    await Promise.all([
                        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                        faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL)
                    ]);
                    console.log("AI Readiness Verified - Models Loaded from Cloud");
                } catch (err) {
                    console.error("AI Model Loading Failed:", err);
                }
            }
        };

        if (parsed.session) initProctoring();

        const handleVisibility = () => { if (document.hidden) triggerAlert('Warning: Tab switch detected!'); };
        const handleMouseLeave = (e) => { if (e.clientY <= 0) triggerAlert('Warning: Mouse left the window boundaries!'); };

        document.addEventListener('visibilitychange', handleVisibility);
        document.addEventListener('mouseleave', handleMouseLeave);

        return () => {
            if (detectionInterval) clearInterval(detectionInterval);
            document.removeEventListener('visibilitychange', handleVisibility);
            document.removeEventListener('mouseleave', handleMouseLeave);
            const stream = videoRef.current?.srcObject;
            if (stream) stream.getTracks().forEach(t => t.stop());
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        };
    }, [navigate]);

    useEffect(() => {
        if (!session) return;
        const timer = setInterval(() => {
            setTimeLeft((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    handleEndSession();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [session]);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleSendMessage = async () => {
        if ((!inputText.trim() && !code.trim()) || loading) return;

        const userMsg = inputText.trim();
        const currentCode = code;

        const fullUserMessage = isCodingMode
            ? `${userMsg}\n\n[SOLVED CODE]:\n\`\`\`${language}\n${currentCode}\n\`\`\``
            : userMsg;

        setInputText('');
        setMessages((prev) => [...prev, {
            role: 'user',
            content: userMsg,
            hasCode: isCodingMode,
            codeSnippet: currentCode
        }]);
        setLoading(true);

        try {
            const res = await interviewChat({
                sessionId: session._id,
                userMessage: fullUserMessage
            });

            const data = res.data;
            const aiReply = data.reply + " " + (data.next_question || "");

            if (data.is_coding) {
                setIsCodingMode(true);
                setCodingTopic(data.coding_topic || "Technical Task");
                setCode(data.initial_code || "");
                if (session.domain.toLowerCase().includes('sql')) setLanguage('sql');
                else if (session.domain.toLowerCase().includes('java')) setLanguage('java');
                else if (session.domain.toLowerCase().includes('python')) setLanguage('python');
                else setLanguage('javascript');
            } else {
                setIsCodingMode(false);
            }

            setMessages((prev) => [...prev, { role: 'assistant', content: aiReply }]);
            speakText(aiReply);

        } catch (err) {
            console.error("Chat Error:", err);
            setMessages((prev) => [...prev, { role: 'assistant', content: "Sorry, I encountered an error. Please try again." }]);
        } finally {
            setLoading(false);
        }
    };

    const handleEndSession = async () => {
        try {
            const total = Object.values(emotionHistory.current).reduce((a, b) => a + b, 0);
            
            // Domain-specific analysis logic
            const domain = session?.domain || "General";
            const confidence = Math.round(((emotionHistory.current.happy + emotionHistory.current.neutral) / (total || 1)) * 100);
            const engagement = Math.round(((emotionHistory.current.surprised + emotionHistory.current.happy) / (total || 1)) * 100);
            const stats = emotionHistory.current;
            let dominantTrait = 'Focused';
            
            if ((stats.distracted / (total || 1)) > 0.12) dominantTrait = 'Distracted';
            else if ((stats.lookingAway / (total || 1)) > 0.12) dominantTrait = 'Looking Away';
            else if ((stats.happy / (total || 1)) > 0.08) dominantTrait = 'Confident';
            else if ((stats.surprised / (total || 1)) > 0.08) dominantTrait = 'Engaged';
            else {
                const mostFreq = Object.keys(stats).reduce((a, b) => stats[a] > stats[b] ? a : b);
                const displayMap = {
                    'happy': 'Confident', 'neutral': 'Focused', 'surprised': 'Engaged',
                    'fearful': 'Anxious', 'sad': 'Anxious', 'angry': 'Intense',
                    'lookingAway': 'Looking Away', 'distracted': 'Distracted'
                };
                dominantTrait = displayMap[mostFreq] || 'Focused';
            }

            const adviceMap = {
                'Confident': 'You maintained strong eye contact and displayed high self-assurance. Focus on using the STAR method for technical answers.',
                'Anxious': 'You appeared hesitant during complex questions. Practice mock technical drills to build fluency and reduce stress.',
                'Engaged': 'Your active listening and responsiveness were excellent; this builds strong rapport with recruiters.',
                'Intense': 'You showed deep focus, but try to adopt a more approachable posture during soft-skill rounds.',
                'Focused': 'Composure is professional; adding more vocal enthusiasm can help project your passion.',
                'Looking Away': 'Frequent gaze deviation was detected. This can be interpreted as a lack of focus or seeking external help.',
                'Distracted': 'You were frequently out of frame or distracted. Maintaining a steady presence is key for virtual interviews.'
            };

            const specificAdvice = adviceMap[dominantTrait] || "Maintain professional composure and keep practicing your delivery.";

            // Add performance-based context
            const performancePrefix = confidence > 75 ? "Your technical presence was impressive." : 
                                      confidence > 50 ? "Your performance was stable but had room for more assertion." :
                                      "You seemed to struggle with confidence during the technical segments.";

            if (domain.toLowerCase().includes("tech") || domain.toLowerCase().includes("dev")) {
                feedback = `${performancePrefix} As a ${domain} candidate, ${specificAdvice.toLowerCase()}`;
            } else if (domain.toLowerCase().includes("hr") || domain.toLowerCase().includes("management")) {
                feedback = `${performancePrefix} For ${domain} roles, ${specificAdvice.toLowerCase()}`;
            } else {
                feedback = `${performancePrefix} During this ${domain} session, ${specificAdvice.toLowerCase()}`;
            }

            const report = {
                confidence: confidence,
                stress: Math.round(((emotionHistory.current.fearful + emotionHistory.current.sad) / (total || 1)) * 100),
                engagement: engagement,
                dominantTrait: dominantTrait,
                feedback: feedback
            };

            await endSessionAPI({ 
                interviewId: session._id,
                personalityReport: report
            });

            const stream = videoRef.current?.srcObject;
            if (stream) stream.getTracks().forEach(t => t.stop());
            navigate(`/results/${session._id}`);
        } catch (err) {
            console.error("End Session Error", err);
            navigate('/dashboard');
        }
    };

    const formatTime = (seconds) => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    if (!session) {
        return (
            <div className="h-screen flex flex-col items-center justify-center bg-white">
                <div className="w-10 h-10 border-4 border-slate-100 border-t-indigo-500 rounded-full animate-spin mb-4"></div>
                <p className="text-slate-400 font-bold tracking-widest uppercase text-[10px]">Initializing session</p>
            </div>
        );
    }

    return (
        <div className="flex h-screen bg-slate-50/30 overflow-hidden">
            {/* Sidebar Monitoring */}
            <aside className="w-80 bg-white border-r border-slate-100 p-8 hidden lg:flex flex-col gap-10 animate-in fade-in slide-in-from-left duration-700">
                <div className="space-y-6">
                    {/* Camera Feed Card */}
                    <div className="relative group">
                        <div className="relative aspect-video bg-slate-900 rounded-3xl overflow-hidden shadow-2xl shadow-indigo-100/20 border border-slate-200/50">
                            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover transform scale-x-110" />
                            <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-md rounded-xl border border-white/10">
                                <div className="w-1.5 h-1.5 bg-rose-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.8)]"></div>
                                <span className="text-[9px] font-bold text-white uppercase tracking-widest">Self Feed</span>
                            </div>
                        </div>
                    </div>

                    {/* Security Status Card */}
                    <div className="p-6 bg-white rounded-3xl border border-slate-100 shadow-sm space-y-6">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-indigo-50 rounded-2xl flex items-center justify-center border border-indigo-100/50">
                                <ShieldCheck className="w-5 h-5 text-indigo-500" />
                            </div>
                            <div>
                                <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">Privacy Seal</h4>
                                <p className="text-sm font-bold text-slate-900">Active Monitoring</p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            {[
                                { label: 'Facial presence', status: 'Optimal', color: 'emerald' },
                                { label: 'Device restricted', status: 'Secure', color: 'emerald' },
                                { label: 'Atmosphere', status: 'Quiet', color: 'emerald' }
                            ].map((item, i) => (
                                <div key={i} className="flex justify-between items-center group">
                                    <span className="text-[10px] font-bold text-slate-400 group-hover:text-slate-600 transition-colors uppercase tracking-tight">{item.label}</span>
                                    <div className="flex items-center gap-2">
                                        <div className={`w-1.5 h-1.5 rounded-full bg-${item.color}-500 shadow-[0_0_5px_rgba(16,185,129,0.5)]`}></div>
                                        <span className={`text-[10px] font-bold text-${item.color}-600 uppercase`}>{item.status}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Personality Analysis Card */}
                <div className="p-6 bg-white rounded-3xl border border-slate-100 shadow-sm space-y-6">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-indigo-50 rounded-2xl flex items-center justify-center border border-indigo-100/50">
                            <Zap className="w-5 h-5 text-indigo-500" />
                        </div>
                        <div>
                            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">Behavioral Analysis</h4>
                            <p className="text-sm font-bold text-slate-900">Personality Pulse</p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="flex justify-between items-center group">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Dominant Emotion</span>
                            <span className="text-[10px] font-bold text-indigo-600 uppercase bg-indigo-50 px-2 py-0.5 rounded-lg">{currentEmotion}</span>
                        </div>
                        <div className="flex justify-between items-center group">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Confidence State</span>
                            <div className="flex items-center gap-2">
                                <div className={`w-1.5 h-1.5 rounded-full ${personalityPulse === 'Confident' ? 'bg-emerald-500' : personalityPulse === 'Anxious' ? 'bg-rose-500' : 'bg-indigo-500'} animate-pulse`}></div>
                                <span className={`text-[10px] font-bold ${personalityPulse === 'Confident' ? 'text-emerald-600' : personalityPulse === 'Anxious' ? 'text-rose-600' : 'text-indigo-600'} uppercase`}>{personalityPulse}</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-auto p-6 bg-slate-50/50 rounded-3xl border border-slate-100 flex flex-col items-center gap-3">
                    <ShieldCheck className="w-5 h-5 text-indigo-300" />
                    <p className="text-[10px] leading-relaxed text-slate-400 font-bold text-center tracking-tight px-2 uppercase">
                        AI-driven biometric analysis active
                    </p>
                </div>
            </aside>

            {/* Main Center Area */}
            <main className="flex-grow flex flex-col bg-white overflow-hidden relative">
                {/* Security Alerts */}
                {showAlert && (
                    <div className="absolute top-8 left-1/2 -translate-x-1/2 z-50 animate-in zoom-in slide-in-from-top-12 duration-500 w-max max-w-[90%]">
                        <div className="bg-white/95 backdrop-blur-xl px-6 py-3.5 rounded-2xl shadow-2xl border border-rose-100 flex items-center gap-4">
                            <div className="w-9 h-9 bg-rose-500 rounded-xl flex items-center justify-center shrink-0 shadow-lg shadow-rose-200">
                                <AlertCircle className="w-5 h-5 text-white" />
                            </div>
                            <div>
                                <h5 className="text-rose-600 font-bold text-[9px] uppercase tracking-widest">Protocol Warning</h5>
                                <p className="text-slate-900 font-bold text-sm tracking-tight">{alertMsg}</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Top Interaction Bar */}
                <div className="px-8 py-5 border-b border-slate-100 bg-white/60 backdrop-blur-xl sticky top-0 z-10 shrink-0 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-100 transition-transform hover:scale-105">
                            <User className="text-white w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="font-bold text-slate-900 text-lg tracking-tight">AI Interviewer</h2>
                            <div className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{session.domain}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-6">
                        <div className="flex items-center gap-3 bg-slate-50 px-5 py-2.5 rounded-2xl border border-slate-100">
                            <Clock className={`w-4 h-4 ${timeLeft < 60 ? 'text-rose-500' : 'text-slate-400'}`} />
                            <span className={`font-mono font-bold text-xl tracking-tighter ${timeLeft < 60 ? 'text-rose-500 animate-pulse' : 'text-slate-800'}`}>
                                {formatTime(timeLeft)}
                            </span>
                        </div>
                        <button
                            onClick={handleEndSession}
                            className="bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold text-xs hover:bg-black transition-all active:scale-95 uppercase tracking-widest shadow-xl shadow-slate-200"
                        >
                            Finalize
                        </button>
                    </div>
                </div>

                {/* Chat Scrollbox */}
                <div className="flex-grow overflow-y-auto px-8 py-12 space-y-10 bg-slate-50/20">
                    <div className="mx-auto max-w-3xl space-y-10">
                        {messages.map((msg, idx) => (
                            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-6 duration-500`}>
                                <div className={`flex items-start gap-4 max-w-[85%] ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                                    <div className={`w-8 h-8 rounded-xl shrink-0 mt-1 flex items-center justify-center border ${msg.role === 'user'
                                        ? 'bg-white border-indigo-100 text-indigo-600 shadow-sm'
                                        : 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-100'
                                        }`}>
                                        {msg.role === 'user' ? <User className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
                                    </div>
                                    <div className={`px-7 py-5 rounded-3xl relative transition-all shadow-sm ${msg.role === 'user'
                                        ? 'bg-white text-slate-800 border border-indigo-50 rounded-tr-none'
                                        : 'bg-white text-slate-800 border border-slate-100 rounded-tl-none'
                                        }`}>
                                        <p className="leading-relaxed text-base font-medium whitespace-pre-wrap">{msg.content}</p>

                                        {msg.hasCode && (
                                            <div className="mt-4 p-4 bg-slate-900 rounded-2xl border border-slate-800 font-mono text-xs overflow-x-auto shadow-inner">
                                                <div className="flex justify-between items-center mb-2 px-1">
                                                    <span className="text-slate-500 font-bold uppercase tracking-widest text-[9px]">{language} snippet</span>
                                                </div>
                                                <pre className="text-indigo-200/90">{msg.codeSnippet}</pre>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {interimSpeech && (
                            <div className="flex justify-end animate-in fade-in slide-in-from-bottom-2 duration-300">
                                <div className="bg-indigo-50/50 border border-indigo-100 px-6 py-4 rounded-3xl rounded-tr-none text-indigo-400 text-sm font-medium italic">
                                    {interimSpeech}...
                                </div>
                            </div>
                        )}
                        <div ref={chatEndRef} />
                    </div>
                </div>

                {/* Input Area */}
                <div className="px-8 py-8 bg-white border-t border-slate-100 shrink-0">
                    <div className="mx-auto max-w-3xl">
                        <div className="relative flex items-end gap-4 bg-slate-50 p-2 rounded-[2rem] border border-slate-100 focus-within:border-indigo-200 transition-all shadow-inner group">
                            <button
                                onClick={isListening ? stopListening : startListening}
                                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${isListening
                                    ? 'bg-rose-500 text-white animate-pulse shadow-lg shadow-rose-200'
                                    : 'bg-white text-slate-400 hover:text-indigo-500 shadow-sm'
                                    }`}
                            >
                                {isListening ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
                            </button>

                            <textarea
                                value={inputText}
                                onChange={(e) => setInputText(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        handleSendMessage();
                                    }
                                }}
                                placeholder="Share your thoughts..."
                                className="flex-grow bg-transparent border-none focus:ring-0 py-4 px-2 text-slate-700 font-medium placeholder:text-slate-300 resize-none min-h-[56px] max-h-32"
                                rows="1"
                            />

                            <button
                                onClick={handleSendMessage}
                                disabled={loading || (!inputText.trim() && !code.trim())}
                                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${loading || (!inputText.trim() && !code.trim())
                                    ? 'bg-slate-100 text-slate-300'
                                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-100 active:scale-95'
                                    }`}
                            >
                                <Send className="w-6 h-6" />
                            </button>
                        </div>
                    </div>
                </div>
            </main>

            {/* Coding Pane (Conditional Overlay) */}
            {isCodingMode && (
                <div className="fixed inset-y-0 right-0 w-1/2 bg-[#1e1e1e] z-40 border-l border-slate-800 animate-in slide-in-from-right duration-700 shadow-2xl flex flex-col">
                    <div className="px-8 py-6 bg-[#252525] border-b border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 bg-indigo-500/10 rounded-xl flex items-center justify-center border border-indigo-500/20">
                                <Code2 className="w-5 h-5 text-indigo-400" />
                            </div>
                            <div>
                                <h3 className="text-white font-bold text-sm tracking-tight">{codingTopic}</h3>
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Technical Assessment</span>
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="bg-slate-800/50 px-3 py-1.5 rounded-lg border border-slate-700">
                                <span className="text-[9px] font-bold text-indigo-400 uppercase tracking-widest">{language}</span>
                            </div>
                            <button
                                onClick={() => setIsCodingMode(false)}
                                className="p-2 text-slate-500 hover:text-white transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>
                    </div>
                    <div className="flex-grow relative">
                        <Editor
                            height="100%"
                            theme="vs-dark"
                            language={language}
                            value={code}
                            onChange={(val) => setCode(val)}
                            options={{
                                fontSize: 14,
                                minimap: { enabled: false },
                                scrollBeyondLastLine: false,
                                automaticLayout: true,
                                padding: { top: 25 },
                                fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                                fontWeight: "500",
                                lineNumbers: 'on',
                                renderLineHighlight: 'none',
                                smoothScrolling: true,
                                cursorSmoothCaretAnimation: "on"
                            }}
                        />
                    </div>
                    <div className="p-6 bg-[#1e1e1e] border-t border-slate-800 flex items-center gap-4">
                        <div className="w-8 h-8 bg-slate-800 rounded-lg flex items-center justify-center">
                            <Terminal className="w-4 h-4 text-slate-500" />
                        </div>
                        <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Runtime Console</span>
                        <div className="flex-grow h-1 bg-slate-800 rounded-full overflow-hidden">
                            <div className="w-1/3 h-full bg-emerald-500/30 transition-all duration-1000"></div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default InterviewChat;
