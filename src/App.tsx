/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef, TouchEvent } from 'react';
import { io, Socket } from 'socket.io-client';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Package, 
  Edit3, 
  Save, 
  RefreshCw, 
  AlertTriangle,
  AlertCircle,
  CupSoda,
  Snowflake,
  Truck,
  Home
} from 'lucide-react';
import { Product, StockChange } from './types';
import { INITIAL_PRODUCTS } from './data/products';
import { ProductCard } from './components/ProductCard';
import { ConfirmationDialog } from './components/ConfirmationDialog';
import { TransferDialog } from './components/TransferDialog';
import { RulesDialog } from './components/RulesDialog';
import { isDangerStock } from './utils/warningRules';

const STORAGE_KEY_PREFIX = 'stock_manager_data_';

const loadLocationProducts = (loc: 'roulote' | 'casa'): Product[] => {
  const savedData = localStorage.getItem(`${STORAGE_KEY_PREFIX}${loc}`);
  if (savedData) {
    try {
      const parsed: Product[] = JSON.parse(savedData);
      const savedMap = new Map(parsed.map(p => [p.id, p]));
      return INITIAL_PRODUCTS.map(initial => {
        const saved = savedMap.get(initial.id);
        return {
          ...initial,
          stock: saved && saved.stock !== undefined ? saved.stock : initial.stock,
          active: saved && saved.active !== undefined ? saved.active : initial.active,
        };
      });
    } catch (e) {
      return INITIAL_PRODUCTS;
    }
  }
  return INITIAL_PRODUCTS;
};

export default function App() {
  const [activeLocation, setActiveLocation] = useState<'roulote' | 'casa'>('roulote');
  const [rouloteProducts, setRouloteProducts] = useState<Product[]>([]);
  const [casaProducts, setCasaProducts] = useState<Product[]>([]);
  const [draftProducts, setDraftProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [activeCategory, setActiveCategory] = useState<'geral' | 'smoothies' | 'granizados'>('geral');

  // New state to hold Roulote products for transfer summary
  const [rouloteProductsForTransfer, setRouloteProductsForTransfer] = useState<Product[]>([]);

  // Touch swipe handling to switch between Roulote and Casa
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (e: TouchEvent) => {
    if (isEditing || isRulesOpen || isConfirming || isTransferring) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (isEditing || isRulesOpen || isConfirming || isTransferring) return;
    if (touchStartX.current === null || touchStartY.current === null) return;

    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;

    const deltaX = touchEndX - touchStartX.current;
    const deltaY = touchEndY - touchStartY.current;

    // Trigger swipe if horizontal displacement is > 50px and significantly larger than vertical displacement
    if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
      if (deltaX < 0 && activeLocation === 'roulote') {
        // Swiped left -> Switch to Casa
        handleSelectLocation('casa');
      } else if (deltaX > 0 && activeLocation === 'casa') {
        // Swiped right -> Switch to Roulote
        handleSelectLocation('roulote');
      }
    }

    touchStartX.current = null;
    touchStartY.current = null;
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  const handleSelectCategory = (cat: 'geral' | 'smoothies' | 'granizados') => {
    setActiveCategory(cat);
    scrollToTop();
  };

  const handleSelectLocation = (loc: 'roulote' | 'casa') => {
    setActiveLocation(loc);
    scrollToTop();
  };

  const socketRef = useRef<Socket | null>(null);

  // Initialize Socket.io connection and initial fetch
  useEffect(() => {
    // 1. Load initial local cache fast while connecting
    const rouloteData = loadLocationProducts('roulote');
    const casaData = loadLocationProducts('casa');
    setRouloteProducts(rouloteData);
    setCasaProducts(casaData);
    setDraftProducts(activeLocation === 'roulote' ? rouloteData : casaData);
    setIsLoading(false);

    // 2. Connect via Socket.io for real-time instant sync
    const socket = io();
    socketRef.current = socket;

    socket.on('stock_updated', (data: { roulote: Product[]; casa: Product[] }) => {
      if (data && data.roulote && data.casa) {
        setRouloteProducts(data.roulote);
        setCasaProducts(data.casa);
        localStorage.setItem(`${STORAGE_KEY_PREFIX}roulote`, JSON.stringify(data.roulote));
        localStorage.setItem(`${STORAGE_KEY_PREFIX}casa`, JSON.stringify(data.casa));
        setLastSync(new Date());
      }
    });

    // 3. HTTP fetch fallback to sync on boot
    fetch('/api/stock')
      .then(res => res.json())
      .then(data => {
        if (data && data.roulote && data.casa) {
          setRouloteProducts(data.roulote);
          setCasaProducts(data.casa);
          localStorage.setItem(`${STORAGE_KEY_PREFIX}roulote`, JSON.stringify(data.roulote));
          localStorage.setItem(`${STORAGE_KEY_PREFIX}casa`, JSON.stringify(data.casa));
          setLastSync(new Date());
        }
      })
      .catch(err => {
        console.warn('API fetch stock notice (offline/local fallback active):', err);
      });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Synchronize draftProducts when location or active location stock changes
  useEffect(() => {
    const currentData = activeLocation === 'roulote' ? rouloteProducts : casaProducts;
    if (!isEditing) {
      setDraftProducts(currentData);
    }
    
    if (activeLocation === 'casa' && activeCategory === 'granizados') {
      setActiveCategory('geral');
    }

    scrollToTop();
  }, [activeLocation, rouloteProducts, casaProducts, isEditing]);

  useEffect(() => {
    scrollToTop();
  }, [activeCategory]);

  const products = activeLocation === 'roulote' ? rouloteProducts : casaProducts;
  const otherLocationProducts = activeLocation === 'roulote' ? casaProducts : rouloteProducts;

  const handleStockChange = (id: string, delta: number) => {
    setDraftProducts(prev => prev.map(p => {
      if (p.id === id) {
        const isMlFlavor = p.category === 'granizados' && p.id !== 'granizado_base';
        const maxLimit = isMlFlavor ? 1000 : Infinity;
        const newStock = Math.min(maxLimit, Math.max(0, p.stock + delta));
        return { ...p, stock: newStock };
      }
      return p;
    }));
  };

  const handleToggleActive = async (id: string) => {
    const toggle = (list: Product[]) => list.map(p => {
      if (p.id === id) {
        return { ...p, active: p.active === false ? true : false };
      }
      return p;
    });

    const payload = { location: activeLocation, id };

    if (socketRef.current?.connected) {
      socketRef.current.emit('toggle_active', payload);
    } else {
      fetch('/api/stock/toggle-active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(console.error);
    }

    if (activeLocation === 'roulote') {
      setRouloteProducts(prev => {
        const updated = toggle(prev);
        localStorage.setItem(`${STORAGE_KEY_PREFIX}roulote`, JSON.stringify(updated));
        return updated;
      });
    } else {
      setCasaProducts(prev => {
        const updated = toggle(prev);
        localStorage.setItem(`${STORAGE_KEY_PREFIX}casa`, JSON.stringify(updated));
        return updated;
      });
    }
    setDraftProducts(prev => toggle(prev));
  };

  const categoryLowStock = useMemo(() => {
    const list = isEditing ? draftProducts : products;
    const checkLow = (cat: string) =>
      list.some(p => {
        if ((p.category || 'geral') !== cat || p.active === false) return false;
        const otherP = otherLocationProducts.find(o => o.id === p.id);
        const otherStock = otherP ? otherP.stock : 0;
        return isDangerStock(p.id, activeLocation, p.stock, otherStock, p.category);
      });

    return {
      geral: checkLow('geral'),
      smoothies: checkLow('smoothies'),
      granizados: activeLocation === 'roulote' ? checkLow('granizados') : false,
    };
  }, [isEditing, draftProducts, products, activeLocation, otherLocationProducts]);

  const currentList = useMemo(() => {
    const all = isEditing ? draftProducts : products;
    if (activeLocation === 'casa') {
      return all.filter(p => p.category !== 'granizados' && (p.category || 'geral') === activeCategory);
    }
    return all.filter(p => (p.category || 'geral') === activeCategory);
  }, [isEditing, draftProducts, products, activeCategory, activeLocation]);

  const changes = useMemo(() => {
    const list: StockChange[] = [];
    draftProducts.forEach((draft) => {
      const original = products.find(p => p.id === draft.id);
      if (original && draft.stock !== original.stock) {
        list.push({
          productId: draft.id,
          productName: draft.name,
          category: draft.category,
          oldStock: original.stock,
          newStock: draft.stock
        });
      }
    });
    return list;
  }, [draftProducts, products]);

  const handleTrySave = () => {
    if (changes.length === 0) {
      setIsEditing(false);
      return;
    }

    // Check for decreases in Casa to trigger transfer flow
    if (activeLocation === 'casa') {
      const decreases = changes.filter(c => c.newStock < c.oldStock);
      if (decreases.length > 0) {
        setRouloteProductsForTransfer(rouloteProducts);
        setIsTransferring(true);
        return;
      }
    }

    setIsConfirming(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    await new Promise(resolve => setTimeout(resolve, 300));
    
    try {
      const payload = {
        location: activeLocation,
        products: draftProducts,
      };

      if (socketRef.current?.connected) {
        socketRef.current.emit('update_stock', payload);
      } else {
        await fetch('/api/stock/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      localStorage.setItem(`${STORAGE_KEY_PREFIX}${activeLocation}`, JSON.stringify(draftProducts));
      if (activeLocation === 'roulote') {
        setRouloteProducts(draftProducts);
      } else {
        setCasaProducts(draftProducts);
      }
      setIsConfirming(false);
      setIsEditing(false);
      setLastSync(new Date());
    } catch (error) {
      console.error('Save error:', error);
      alert('Erro ao guardar alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmTransfer = async (transferToRoulote: boolean) => {
    setIsSaving(true);
    await new Promise(resolve => setTimeout(resolve, 400));

    try {
      let updatedRoulote = rouloteProductsForTransfer;

      if (transferToRoulote) {
        const decreases = changes.filter(c => c.newStock < c.oldStock);
        updatedRoulote = rouloteProductsForTransfer.map(p => {
          const change = decreases.find(d => d.productId === p.id);
          if (change) {
            const delta = change.oldStock - change.newStock;
            return { ...p, stock: p.stock + delta };
          }
          return p;
        });
      }

      const payload = {
        casaProducts: draftProducts,
        rouloteProducts: updatedRoulote,
      };

      if (socketRef.current?.connected) {
        socketRef.current.emit('transfer_stock', payload);
      } else {
        await fetch('/api/stock/transfer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      localStorage.setItem(`${STORAGE_KEY_PREFIX}casa`, JSON.stringify(draftProducts));
      setCasaProducts(draftProducts);

      if (transferToRoulote) {
        localStorage.setItem(`${STORAGE_KEY_PREFIX}roulote`, JSON.stringify(updatedRoulote));
        setRouloteProducts(updatedRoulote);
      }

      setIsTransferring(false);
      setIsEditing(false);
      setLastSync(new Date());
    } catch (e) {
      alert('Erro ao processar a transferência.');
    } finally {
      setIsSaving(false);
    }
  };

  const resetToInitial = async () => {
    if (confirm(`Tem a certeza que deseja repor o stock inicial de ${activeLocation === 'roulote' ? 'Roulote' : 'Casa'}? Todos os dados atuais deste local serão perdidos.`)) {
      const payload = { location: activeLocation };

      if (socketRef.current?.connected) {
        socketRef.current.emit('reset_stock', payload);
      } else {
        fetch('/api/stock/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(console.error);
      }

      localStorage.removeItem(`${STORAGE_KEY_PREFIX}${activeLocation}`);
      if (activeLocation === 'roulote') {
        setRouloteProducts(INITIAL_PRODUCTS);
      } else {
        setCasaProducts(INITIAL_PRODUCTS);
      }
      setDraftProducts(INITIAL_PRODUCTS);
      setLastSync(new Date());
    }
  };

  return (
    <div
      className="min-h-screen bg-neutral-50 text-neutral-900 font-sans"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-neutral-900 rounded-lg flex items-center justify-center text-white">
              <Package size={18} />
            </div>
            <h1 className="font-bold text-lg hidden sm:block">Gestão de Stock</h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            {lastSync && (
              <span className="text-[10px] sm:text-xs text-neutral-400 hidden xs:block">
                Última atualização: {lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            
            {!isEditing ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsRulesOpen(true)}
                  className="p-2 text-amber-600 hover:text-amber-700 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 rounded-xl transition-all flex items-center justify-center shadow-2xs"
                  title="Regras de Aviso de Perigo"
                >
                  <AlertCircle size={18} />
                </button>
                <button
                  onClick={resetToInitial}
                  className="p-2 text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 rounded-xl transition-all"
                  title="Repor Stock Inicial"
                >
                  <RefreshCw size={18} />
                </button>
                <button
                  onClick={() => setIsEditing(true)}
                  className="flex items-center gap-2 bg-neutral-900 text-white py-2 px-3 sm:px-4 rounded-xl text-sm font-semibold hover:bg-neutral-800 transition-colors"
                >
                  <Edit3 size={16} />
                  <span className="hidden xs:inline">Editar Stock</span>
                  <span className="xs:hidden">Editar</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setIsEditing(false);
                    setDraftProducts(products);
                  }}
                  className="py-2 px-3 sm:px-4 text-sm font-semibold text-neutral-500 hover:text-neutral-700 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleTrySave}
                  disabled={changes.length === 0}
                  className="flex items-center gap-2 bg-neutral-900 text-white py-2 px-3 sm:px-4 rounded-xl text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-50"
                >
                  <Save size={16} />
                  <span>Confirmar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Location Switcher */}
      <div className="bg-neutral-100 border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 py-3 flex gap-2">
          <button
            onClick={() => handleSelectLocation('roulote')}
            disabled={isEditing}
            className={`flex-1 flex items-center justify-center gap-3 py-3 px-4 rounded-2xl font-bold transition-all shadow-xs ${
              activeLocation === 'roulote'
                ? 'bg-white text-neutral-900 border-2 border-neutral-900'
                : 'bg-neutral-200/50 text-neutral-500 hover:bg-neutral-200 border-2 border-transparent'
            } ${isEditing ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <Truck size={20} />
            <span>Roulote</span>
          </button>
          <button
            onClick={() => handleSelectLocation('casa')}
            disabled={isEditing}
            className={`flex-1 flex items-center justify-center gap-3 py-3 px-4 rounded-2xl font-bold transition-all shadow-xs ${
              activeLocation === 'casa'
                ? 'bg-white text-neutral-900 border-2 border-neutral-900'
                : 'bg-neutral-200/50 text-neutral-500 hover:bg-neutral-200 border-2 border-transparent'
            } ${isEditing ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <Home size={20} />
            <span>Casa</span>
          </button>
        </div>
      </div>

      {/* Category Navigation Tabs */}
      <div className="bg-white border-b border-neutral-200 sticky top-16 z-30 shadow-xs">
        <div className={`max-w-7xl mx-auto px-1 sm:px-4 grid ${activeLocation === 'roulote' ? 'grid-cols-3' : 'grid-cols-2'} w-full`}>
          <button
            onClick={() => handleSelectCategory('geral')}
            className={`flex items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-1 sm:px-3 font-semibold text-xs sm:text-sm border-b-2 transition-colors ${
              activeCategory === 'geral'
                ? 'border-neutral-900 text-neutral-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Package className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" />
            <span className="truncate">Geral</span>
            <span className="text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-normal flex items-center gap-0.5 shrink-0">
              <span>{products.filter(p => (p.category || 'geral') === 'geral').length}</span>
              {categoryLowStock.geral && (
                <AlertTriangle className="w-3 h-3 text-red-500 fill-red-500/10 shrink-0" title="Aviso de perigo nesta categoria" />
              )}
            </span>
          </button>

          <button
            onClick={() => handleSelectCategory('smoothies')}
            className={`flex items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-1 sm:px-3 font-semibold text-xs sm:text-sm border-b-2 transition-colors ${
              activeCategory === 'smoothies'
                ? 'border-neutral-900 text-neutral-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <CupSoda className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" />
            <span className="truncate">Smoothies</span>
            <span className="text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-normal flex items-center gap-0.5 shrink-0">
              <span>{products.filter(p => p.category === 'smoothies').length}</span>
              {categoryLowStock.smoothies && (
                <AlertTriangle className="w-3 h-3 text-red-500 fill-red-500/10 shrink-0" title="Aviso de perigo nesta categoria" />
              )}
            </span>
          </button>

          {activeLocation === 'roulote' && (
            <button
              onClick={() => handleSelectCategory('granizados')}
              className={`flex items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-1 sm:px-3 font-semibold text-xs sm:text-sm border-b-2 transition-colors ${
                activeCategory === 'granizados'
                  ? 'border-neutral-900 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700'
              }`}
            >
              <Snowflake className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" />
              <span className="truncate">Granizados</span>
              <span className="text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-normal flex items-center gap-0.5 shrink-0">
                <span>{products.filter(p => p.category === 'granizados').length}</span>
                {categoryLowStock.granizados && (
                  <AlertTriangle className="w-3 h-3 text-red-500 fill-red-500/10 shrink-0" title="Aviso de perigo nesta categoria" />
                )}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-2 sm:px-4 py-4 sm:py-8">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-32 text-neutral-400">
            <RefreshCw size={32} className="animate-spin mb-4" />
            <p className="font-medium">A carregar stock...</p>
          </div>
        ) : (
          <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-6">
            {currentList.map((product: Product) => {
              const otherP = otherLocationProducts.find(o => o.id === product.id);
              const otherStock = otherP ? otherP.stock : 0;
              const isDanger = product.active !== false && isDangerStock(product.id, activeLocation, product.stock, otherStock, product.category);

              return (
                <ProductCard
                  key={product.id}
                  product={product}
                  isEditing={isEditing}
                  onStockChange={handleStockChange}
                  onToggleActive={handleToggleActive}
                  isDanger={isDanger}
                  location={activeLocation}
                />
              );
            })}
          </div>
        )}
      </main>

      {/* Rules Dialog */}
      <RulesDialog
        isOpen={isRulesOpen}
        onClose={() => setIsRulesOpen(false)}
        defaultCategory={activeCategory}
      />

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={isConfirming}
        changes={changes}
        onConfirm={handleSave}
        onCancel={() => setIsConfirming(false)}
        isSaving={isSaving}
        location={activeLocation}
      />

      {/* Transfer Dialog */}
      <TransferDialog
        isOpen={isTransferring}
        decreases={changes.filter(c => c.newStock < c.oldStock)}
        rouloteProducts={rouloteProductsForTransfer}
        onConfirmTransfer={() => confirmTransfer(true)}
        onConfirmNoTransfer={() => confirmTransfer(false)}
        onCancel={() => setIsTransferring(false)}
        isSaving={isSaving}
      />
    </div>
  );
}

