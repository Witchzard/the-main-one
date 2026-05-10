import React, { useState, useEffect, useMemo } from 'react';
import { 
  Check, 
  X, 
  Eye, 
  Search, 
  Filter, 
  ArrowUpDown, 
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  User,
  Clock,
  AlertCircle,
  LayoutGrid,
  List as ListIcon,
  Maximize2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/src/lib/utils';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp, increment, addDoc } from 'firebase/firestore';

// Types
type PhotoStatus = 'submitted' | 'verified' | 'rejected' | 'fined';

interface Photo {
  id: string;
  url: string;
  userName: string;
  userId: string;
  timestamp: string;
  status: PhotoStatus;
  title: string;
  violationFine?: number;
}

export default function PhotoModeration() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | PhotoStatus>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>('newest');
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  useEffect(() => {
    const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reportsData = snapshot.docs.map(docSnap => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          url: data.imageUrl || '',
          userName: data.reporterName || 'Unknown',
          userId: data.reporterUid || '',
          timestamp: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
          status: (data.status as PhotoStatus) || 'submitted',
          title: data.type || 'Unknown Violation',
          violationFine: data.violationFine
        } as Photo;
      }).filter(p => p.url); // Only include those with photos
      
      setPhotos(reportsData);
      setLoading(false);
    }, (error) => {
      console.error('Photo Moderation Subscription Error:', error);
      handleFirestoreError(error, OperationType.LIST, 'reports');
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Filtering and Sorting
  const filteredPhotos = useMemo(() => {
    let result = [...photos];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      result = result.filter(p => 
        p.userName.toLowerCase().includes(query) || 
        p.title.toLowerCase().includes(query) ||
        p.userId.toLowerCase().includes(query)
      );
    }

    if (filterStatus !== 'all') {
      result = result.filter(p => p.status === filterStatus);
    }

    result.sort((a, b) => {
      const dateA = new Date(a.timestamp).getTime();
      const dateB = new Date(b.timestamp).getTime();
      return sortBy === 'newest' ? dateB - dateA : dateA - dateB;
    });

    return result;
  }, [photos, searchQuery, filterStatus, sortBy]);

  // Actions
  const handleStatusUpdate = async (id: string, status: PhotoStatus) => {
    const photo = photos.find(p => p.id === id);
    if (!photo) return;
    
    try {
      const reportRef = doc(db, 'reports', id);
      await updateDoc(reportRef, {
        status,
        updatedAt: serverTimestamp()
      });

      if (status === 'verified') {
        const userRef = doc(db, 'users', photo.userId);
        const rewardPoints = Math.floor((photo.violationFine || 500) * 0.10);
        await updateDoc(userRef, { sensePoints: increment(rewardPoints) });
        
        await addDoc(collection(db, 'notifications'), {
           userId: photo.userId,
           title: 'Photo Approved!',
           message: `Your photo for ${photo.title} has been approved. You earned ${rewardPoints} points.`,
           type: 'success',
           read: false,
           createdAt: serverTimestamp(),
           link: '/dashboard'
        });
      } else if (status === 'rejected') {
        await addDoc(collection(db, 'notifications'), {
           userId: photo.userId,
           title: 'Photo Rejected',
           message: `Your photo for ${photo.title} has been rejected by moderation.`,
           type: 'error',
           read: false,
           createdAt: serverTimestamp(),
           link: '/dashboard'
        });
      }

      setPhotos(prev => prev.map(p => p.id === id ? { ...p, status } : p));
      if (selectedPhoto?.id === id) {
        setSelectedPhoto(prev => prev ? { ...prev, status } : null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reports/${id}`);
    }
  };

  const handleBulkAction = async (status: PhotoStatus) => {
    try {
      await Promise.all(selectedIds.map(id => handleStatusUpdate(id, status)));
      setSelectedIds([]);
    } catch (error) {
       console.error("Bulk action failed", error);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredPhotos.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredPhotos.map(p => p.id));
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-6 p-4 md:p-8">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">Photo Moderation</h1>
          <p className="text-slate-500 text-sm font-medium">Review and verify user-submitted evidence.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-surface-container p-1 rounded-xl shadow-sm border border-border">
            <button 
              onClick={() => setViewMode('grid')}
              className={cn(
                "p-2 rounded-lg transition-all",
                viewMode === 'grid' ? "bg-white dark:bg-slate-800 text-primary shadow-sm" : "text-slate-400 hover:text-on-surface"
              )}
            >
              <LayoutGrid size={18} />
            </button>
            <button 
              onClick={() => setViewMode('list')}
              className={cn(
                "p-2 rounded-lg transition-all",
                viewMode === 'list' ? "bg-white dark:bg-slate-800 text-primary shadow-sm" : "text-slate-400 hover:text-on-surface"
              )}
            >
              <ListIcon size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row gap-4 items-center">
        <div className="relative flex-1 w-full max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            type="text"
            placeholder="Search reports..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-surface-container rounded-xl border border-border focus:ring-2 focus:ring-primary focus:border-transparent transition-all outline-none text-sm text-on-surface shadow-sm"
          />
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 bg-surface-container px-3 py-2.5 rounded-xl border border-border shadow-sm">
            <Filter size={16} className="text-slate-400" />
            <select 
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-transparent border-none text-sm font-medium text-on-surface outline-none cursor-pointer pr-4"
            >
              <option value="all">All Status</option>
              <option value="submitted">Submitted</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="fined">Fined</option>
            </select>
          </div>

          <div className="flex items-center gap-2 bg-surface-container px-3 py-2.5 rounded-xl border border-border shadow-sm">
            <ArrowUpDown size={16} className="text-slate-400" />
            <select 
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent border-none text-sm font-medium text-on-surface outline-none cursor-pointer pr-4"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Actions Bar */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div 
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: 16 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-primary/5 border border-primary/20 py-3 px-4 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-4">
                <span className="text-sm font-medium text-primary">
                  {selectedIds.length} {selectedIds.length === 1 ? 'item' : 'items'} selected
                </span>
                <button 
                  onClick={toggleSelectAll}
                  className="text-xs font-bold uppercase tracking-wider hover:underline text-primary/70"
                >
                  {selectedIds.length === filteredPhotos.length ? 'Deselect All' : 'Select All'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => handleBulkAction('verified')}
                  className="px-4 py-2 bg-emerald-500 text-white rounded-lg text-sm font-medium hover:bg-emerald-600 transition-colors flex items-center gap-2 shadow-sm"
                >
                  <Check size={16} /> Approve
                </button>
                <button 
                  onClick={() => handleBulkAction('rejected')}
                  className="px-4 py-2 bg-error text-white rounded-lg text-sm font-medium hover:bg-error/90 transition-colors flex items-center gap-2 shadow-sm"
                >
                  <X size={16} /> Reject
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Grid */}
      {filteredPhotos.length > 0 ? (
        <div className={cn(
          "grid gap-6",
          viewMode === 'grid' 
            ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" 
            : "grid-cols-1 gap-4"
        )}>
          {filteredPhotos.map((photo) => (
            <PhotoCard 
              key={photo.id}
              photo={photo}
              isSelected={selectedIds.includes(photo.id)}
              onSelect={() => toggleSelect(photo.id)}
              onView={() => setSelectedPhoto(photo)}
              onApprove={() => handleStatusUpdate(photo.id, 'verified')}
              onReject={() => handleStatusUpdate(photo.id, 'rejected')}
              viewMode={viewMode}
            />
          ))}
        </div>
      ) : (
        <div className="py-20 flex flex-col items-center justify-center text-center">
          <div className="w-20 h-20 bg-surface-container rounded-full flex items-center justify-center mb-6 text-slate-300">
            <LayoutGrid size={32} />
          </div>
          <h3 className="text-xl font-bold text-on-surface mb-2">No photos found</h3>
          <p className="text-slate-500 max-w-sm text-sm">
            We couldn't find any photos matching your current filters. Adjust your search or clear filters to see more results.
          </p>
          <button 
            onClick={() => { setSearchQuery(''); setFilterStatus('all'); }}
            className="mt-6 text-sm text-primary font-medium hover:underline"
          >
            Clear all filters
          </button>
        </div>
      )}

      {/* Modal View */}
      <AnimatePresence>
        {selectedPhoto && (
          <PhotoModal 
            photo={selectedPhoto}
            onClose={() => setSelectedPhoto(null)}
            onApprove={() => handleStatusUpdate(selectedPhoto.id, 'verified')}
            onReject={() => handleStatusUpdate(selectedPhoto.id, 'rejected')}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// Sub-components
interface PhotoCardProps {
  key?: string | number;
  photo: Photo;
  isSelected: boolean;
  onSelect: () => void;
  onView: () => void;
  onApprove: () => void;
  onReject: () => void;
  viewMode: 'grid' | 'list';
}

function PhotoCard({ photo, isSelected, onSelect, onView, onApprove, onReject, viewMode }: PhotoCardProps) {
  const [isLoaded, setIsLoaded] = useState(false);

  if (viewMode === 'list') {
    return (
      <motion.div 
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "bg-surface-container-lowest p-3 rounded-xl border transition-all flex items-center gap-4 group shadow-sm hover:shadow-md",
          isSelected ? "border-primary ring-1 ring-primary/20" : "border-border hover:border-slate-300 dark:hover:border-slate-700"
        )}
      >
        <div className="flex items-center gap-3">
          <div className="px-2">
            <input 
              type="checkbox" 
              checked={isSelected} 
              onChange={onSelect}
              className="w-4 h-4 rounded border-border bg-surface-container-low text-primary focus:ring-primary focus:ring-offset-1 cursor-pointer"
            />
          </div>
          <div className="w-16 h-16 rounded-lg overflow-hidden bg-surface-container flex-shrink-0 relative cursor-pointer" onClick={onView}>
            {!isLoaded && <div className="absolute inset-0 bg-surface-container-high animate-pulse" />}
            <img 
              src={photo.url} 
              className={cn("w-full h-full object-cover transition-opacity duration-300", isLoaded ? "opacity-100" : "opacity-0")} 
              alt={photo.title} 
              referrerPolicy="no-referrer"
              onLoad={() => setIsLoaded(true)}
            />
            <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <Maximize2 className="text-white" size={16} />
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0 py-1">
          <div className="flex items-center gap-3 mb-1">
            <h4 className="font-medium text-sm text-on-surface truncate">{photo.title}</h4>
            <StatusBadge status={photo.status} />
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5"><User size={12} /> {photo.userName}</span>
            <span className="flex items-center gap-1.5"><Clock size={12} /> {new Date(photo.timestamp).toLocaleDateString()}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 pr-2">
          {photo.status === 'submitted' && (
            <>
               <button 
                 onClick={onApprove}
                 className="p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-500 dark:hover:bg-emerald-500/10 rounded-md transition-colors"
                 title="Approve"
               >
                 <Check size={18} />
               </button>
               <button 
                 onClick={onReject}
                 className="p-1.5 text-slate-400 hover:bg-error/10 hover:text-error rounded-md transition-colors"
                 title="Reject"
               >
                 <X size={18} />
               </button>
            </>
          )}
          <button 
            onClick={onView}
            className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-on-surface rounded-md transition-colors ml-2"
            title="View Details"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div 
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "bg-surface-container-lowest rounded-2xl border transition-all overflow-hidden group flex flex-col shadow-sm hover:shadow-md",
        isSelected ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-slate-300 dark:hover:border-slate-700"
      )}
    >
      {/* Image Preview */}
      <div className="relative aspect-square sm:aspect-[4/3] overflow-hidden cursor-pointer bg-surface-container-low" onClick={onView}>
        {!isLoaded && <div className="absolute inset-0 bg-surface-container-high animate-pulse" />}
        <img 
          src={photo.url} 
          alt={photo.title} 
          className={cn("w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out", isLoaded ? "opacity-100" : "opacity-0")}
          referrerPolicy="no-referrer"
          onLoad={() => setIsLoaded(true)}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-between p-4">
          <div className="flex justify-between items-start">
             <input 
               type="checkbox" 
               checked={isSelected} 
               onChange={(e) => { e.stopPropagation(); onSelect(); }}
               className="w-4 h-4 rounded border-white/40 bg-black/20 text-primary focus:ring-primary cursor-pointer shadow-sm"
             />
             <button className="bg-white/20 backdrop-blur-md p-2 rounded-full text-white hover:bg-white/30 transition-colors">
               <Maximize2 size={16} />
             </button>
          </div>
        </div>
        
        {/* Status Badge always visible */}
        <div className="absolute top-3 right-3 shadow-sm group-hover:opacity-0 transition-opacity">
          <StatusBadge status={photo.status} />
        </div>
      </div>

      {/* Content */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div>
          <h4 className="font-medium text-sm text-on-surface truncate mb-2">{photo.title}</h4>
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span className="flex items-center gap-1.5 truncate pr-2"><User size={12} className="shrink-0" /> <span className="truncate">{photo.userName}</span></span>
            <span className="flex items-center gap-1.5 shrink-0"><Clock size={12} /> {new Date(photo.timestamp).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Actions */}
        {photo.status === 'submitted' ? (
          <div className="grid grid-cols-2 gap-2 mt-auto">
            <button 
              onClick={onApprove}
              className="flex items-center justify-center gap-1.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-400 rounded-lg text-xs font-semibold transition-colors"
            >
              <Check size={14} /> Approve
            </button>
            <button 
              onClick={onReject}
              className="flex items-center justify-center gap-1.5 py-2 bg-error/5 hover:bg-error/10 text-error rounded-lg text-xs font-semibold transition-colors"
            >
              <X size={14} /> Reject
            </button>
          </div>
        ) : (
          <div className="mt-auto flex justify-end">
            <StatusBadge status={photo.status} />
          </div>
        )}
      </div>
    </motion.div>
  );
}

function StatusBadge({ status }: { status: PhotoStatus }) {
  const styles: Record<PhotoStatus, string> = {
    submitted: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800/50",
    verified: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50",
    rejected: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800/50",
    fined: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 border-purple-200 dark:border-purple-800/50"
  };

  return (
    <span className={cn(
      "px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border",
      styles[status] || styles.submitted
    )}>
      {status}
    </span>
  );
}

function PhotoModal({ photo, onClose, onApprove, onReject }: { 
  photo: Photo, 
  onClose: () => void, 
  onApprove: () => void, 
  onReject: () => void 
}) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 md:p-12 bg-slate-900/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div 
        initial={{ scale: 0.95, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0, y: 10 }}
        className="bg-surface-container-lowest w-full max-w-5xl rounded-2xl overflow-hidden shadow-2xl flex flex-col md:flex-row h-full max-h-[85vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Image Side */}
        <div className="flex-1 bg-slate-950 flex items-center justify-center relative min-h-[300px] md:min-h-0">
          <img 
            src={photo.url} 
            alt={photo.title} 
            className="w-full h-full object-contain"
            referrerPolicy="no-referrer"
          />
          <button 
            onClick={onClose}
            className="absolute top-4 left-4 p-2.5 bg-black/20 hover:bg-black/40 text-white rounded-full backdrop-blur-md transition-colors md:hidden"
          >
            <ChevronLeft size={20} />
          </button>
        </div>

        {/* Details Side */}
        <div className="w-full md:w-[380px] flex flex-col bg-surface-container-lowest border-l border-border h-full overflow-y-auto">
           {/* Modal Header */}
           <div className="sticky top-0 bg-surface-container-lowest/80 backdrop-blur-md z-10 px-6 py-4 flex items-center justify-between border-b border-border">
             <h3 className="font-semibold text-on-surface">Details</h3>
             <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-on-surface hover:bg-surface-container rounded-md transition-colors hidden md:block">
               <X size={20} />
             </button>
           </div>
           
           <div className="p-6 flex-1 flex flex-col gap-6">
             <div>
                <StatusBadge status={photo.status} />
                <h2 className="text-xl font-bold text-on-surface mt-3 leading-snug">{photo.title}</h2>
             </div>
             
             <div className="space-y-4">
               <div className="flex bg-surface-container/50 rounded-xl p-3 items-center gap-3 border border-border/50">
                 <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                   <User size={18} />
                 </div>
                 <div className="min-w-0">
                   <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Submitted By</p>
                   <p className="text-sm font-medium text-on-surface truncate">{photo.userName}</p>
                 </div>
               </div>

               <div className="flex bg-surface-container/50 rounded-xl p-3 items-center gap-3 border border-border/50">
                 <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                   <Clock size={18} />
                 </div>
                 <div>
                   <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">Date & Time</p>
                   <p className="text-sm font-medium text-on-surface">{new Date(photo.timestamp).toLocaleString()}</p>
                 </div>
               </div>
             </div>

             <div className="p-4 bg-amber-50 dark:bg-amber-900/10 rounded-xl border border-amber-100 dark:border-amber-900/30">
               <h5 className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-500 uppercase tracking-wider mb-2">
                 <AlertCircle size={14} /> Admin Guidelines
               </h5>
               <p className="text-sm text-amber-600/80 dark:text-amber-400/80 leading-relaxed">
                 Verify that the violation is clearly visible. If a vehicle acts improperly, the license plate MUST be readable.
               </p>
             </div>
             
             {/* Moderation Actions below text content */}
             {photo.status === 'submitted' && (
               <div className="mt-auto pt-6 flex flex-col gap-3">
                 <button 
                   onClick={() => { onApprove(); onClose(); }}
                   className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-medium transition-colors"
                 >
                   <Check size={18} /> Verify Evidence
                 </button>
                 <button 
                   onClick={() => { onReject(); onClose(); }}
                   className="w-full flex items-center justify-center gap-2 py-3 bg-white dark:bg-slate-800 hover:bg-error/5 text-error border border-error/20 hover:border-error/40 rounded-xl font-medium transition-colors"
                 >
                   <X size={18} /> Reject Evidence
                 </button>
               </div>
             )}
           </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
