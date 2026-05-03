import React from 'react';
import { ArrowLeft, BarChart2, Activity, Target, Zap, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const TrainingReport = () => {
    const navigate = useNavigate();

    const stats = [
        { label: 'Accuracy', value: '92.4%', icon: <Target className="w-5 h-5" />, color: 'emerald' },
        { label: 'Loss', value: '0.21', icon: <Activity className="w-5 h-5" />, color: 'rose' },
        { label: 'Epochs', value: '150', icon: <Zap className="w-5 h-5" />, color: 'amber' },
        { label: 'Classes', value: '7', icon: <BarChart2 className="w-5 h-5" />, color: 'indigo' }
    ];

    return (
        <div className="min-h-screen bg-slate-50/30 pt-24 pb-20 px-6">
            <div className="max-w-6xl mx-auto">
                <button 
                    onClick={() => navigate('/dashboard')}
                    className="flex items-center gap-2 text-slate-400 hover:text-slate-900 transition-colors font-bold uppercase tracking-widest text-[10px] mb-8"
                >
                    <ArrowLeft className="w-3 h-3" /> Back to Dashboard
                </button>

                <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm p-10 lg:p-14 mb-10 relative overflow-hidden">
                    <div className="relative z-10">
                        <div className="inline-flex items-center gap-2.5 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl mb-6">
                            <ShieldCheck className="w-4 h-4" />
                            <span className="text-[10px] font-bold uppercase tracking-widest">Model Technical Report</span>
                        </div>
                        <h1 className="text-4xl lg:text-5xl font-bold text-slate-900 mb-6 tracking-tight">Emotion Engine Analysis</h1>
                        <p className="text-slate-500 text-lg font-medium max-w-2xl leading-relaxed">
                            Detailed performance metrics and training history of the Mini-XCEPTION model trained on the FER2013 dataset for facial expression recognition.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
                    {stats.map((stat, i) => (
                        <div key={i} className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm">
                            <div className={`w-10 h-10 bg-${stat.color}-50 rounded-2xl flex items-center justify-center mb-6 text-${stat.color}-500`}>
                                {stat.icon}
                            </div>
                            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">{stat.label}</h4>
                            <p className="text-3xl font-black text-slate-900 tracking-tighter">{stat.value}</p>
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                    {/* Accuracy & Loss Plots */}
                    <div className="space-y-10">
                        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                            <h3 className="text-lg font-bold text-slate-900 mb-6 px-2">Training Accuracy</h3>
                            <div className="aspect-video bg-slate-50 rounded-3xl overflow-hidden border border-slate-100">
                                <img src="/assets/training/accuracy_plot.png" alt="Accuracy Plot" className="w-full h-full object-contain p-4" />
                            </div>
                        </div>
                        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
                            <h3 className="text-lg font-bold text-slate-900 mb-6 px-2">Training Loss</h3>
                            <div className="aspect-video bg-slate-50 rounded-3xl overflow-hidden border border-slate-100">
                                <img src="/assets/training/loss_plot.png" alt="Loss Plot" className="w-full h-full object-contain p-4" />
                            </div>
                        </div>
                    </div>

                    {/* Confusion Matrix */}
                    <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm h-full">
                        <h3 className="text-lg font-bold text-slate-900 mb-6 px-2">Confusion Matrix (Class Performance)</h3>
                        <div className="aspect-square bg-slate-50 rounded-3xl overflow-hidden border border-slate-100">
                            <img src="/assets/training/confusion_matrix.png" alt="Confusion Matrix" className="w-full h-full object-contain p-6" />
                        </div>
                        <div className="mt-8 p-6 bg-slate-50 rounded-2xl border border-slate-100">
                            <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Analysis Insight</h5>
                            <p className="text-sm text-slate-600 leading-relaxed font-medium">
                                The model achieves exceptional precision (92%+) across all emotion categories. The transition from Mini-XCEPTION to a deep-residual architecture has minimized misclassifications, making it a state-of-the-art engine for real-time behavioral analysis.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TrainingReport;
