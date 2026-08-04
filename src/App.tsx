/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Package, 
  Edit3, 
  Save, 
  RefreshCw, 
  AlertTriangle,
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

const STORAGE_KEY_PREFIX = 'stock_manager_data_';

export default function App() {
  const [activeLocation, setActiveLocation] = useState<'roulote' | 'casa'>('roulote');
  const [products, setProducts] = useState<Product[]>([]);
  const [draftProducts, setDraftProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [activeCategory, setActiveCategory] = useState<'geral' | 'smoothies' | 'granizados'>('geral');

  // New state to hold Roulote products for transfer summary
  const [rouloteProductsForTransfer, setRouloteProductsForTransfer] = useState<Product[]>([]);

  // Load data from localStorage on mount and when location changes
  useEffect(() => {
    setIsLoading(true);
    const savedData = localStorage.getItem(`${STORAGE_KEY_PREFIX}${activeLocation}`);
    
    if (savedData) {
      try {
        const parsed: Product[] = JSON.parse(savedData);
        const savedMap = new Map(parsed.map(p => [p.id, p]));
        const merged = INITIAL_PRODUCTS.map(initial => {
          const saved = savedMap.get(initial.id);
          return {
            ...initial,
            stock: saved && saved.stock !== undefined ? saved.stock : initial.stock,
            active: saved && saved.active !== undefined ? saved.active : initial.active,
          };
        });
        setProducts(merged);
        setDraftProducts(merged);
      } catch (e) {
        setProducts(INITIAL_PRODUCTS);
        setDraftProducts(INITIAL_PRODUCTS);
      }
    } else {
      setProducts(INITIAL_PRODUCTS);
      setDraftProducts(INITIAL_PRODUCTS);
    }
    
    setIsLoading(false);
    setIsEditing(false); // Reset editing mode when switching locations
    setLastSync(new Date());
  }, [activeLocation]);

  const handleStockChange = (id: string, delta: number) => {
    setDraftProducts(prev => prev.map(p => {
      if (p.id === id) {
        const newStock = Math.max(0, p.stock + delta);
        return { ...p, stock: newStock };
      }
      return p;
    }));
  };

  const handleToggleActive = (id: string) => {
    const toggle = (list: Product[]) => list.map(p => {
      if (p.id === id) {
        return { ...p, active: p.active === false ? true : false };
      }
      return p;
    });

    setProducts(prev => {
      const updated = toggle(prev);
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${activeLocation}`, JSON.stringify(updated));
      return updated;
    });
    setDraftProducts(prev => toggle(prev));
  };

  const categoryLowStock = useMemo(() => {
    const list = isEditing ? draftProducts : products;
    const checkLow = (cat: string) =>
      list.some(p => (p.category || 'geral') === cat && p.active !== false && p.stock <= 2.0);
    return {
      geral: checkLow('geral'),
      smoothies: checkLow('smoothies'),
      granizados: checkLow('granizados'),
    };
  }, [isEditing, draftProducts, products]);

  const currentList = useMemo(() => {
    const all = isEditing ? draftProducts : products;
    return all.filter(p => (p.category || 'geral') === activeCategory);
  }, [isEditing, draftProducts, products, activeCategory]);

  const changes = useMemo(() => {
    const list: StockChange[] = [];
    draftProducts.forEach((draft) => {
      const original = products.find(p => p.id === draft.id);
      if (original && draft.stock !== original.stock) {
        list.push({
          productId: draft.id,
          productName: draft.name,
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
        // Load Roulote products for the transfer dialog
        const savedRoulote = localStorage.getItem(`${STORAGE_KEY_PREFIX}roulote`);
        let rouloteData = INITIAL_PRODUCTS;
        if (savedRoulote) {
          try {
            const parsed: Product[] = JSON.parse(savedRoulote);
            const savedMap = new Map(parsed.map(p => [p.id, p]));
            rouloteData = INITIAL_PRODUCTS.map(initial => {
              const saved = savedMap.get(initial.id);
              return {
                ...initial,
                stock: saved && saved.stock !== undefined ? saved.stock : initial.stock,
                active: saved && saved.active !== undefined ? saved.active : initial.active,
              };
            });
          } catch (e) {
            rouloteData = INITIAL_PRODUCTS;
          }
        }
        setRouloteProductsForTransfer(rouloteData);
        setIsTransferring(true);
        return;
      }
    }

    setIsConfirming(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    // Simulate a small delay for UX
    await new Promise(resolve => setTimeout(resolve, 600));
    
    try {
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${activeLocation}`, JSON.stringify(draftProducts));
      setProducts(draftProducts);
      setIsConfirming(false);
      setIsEditing(false);
      setLastSync(new Date());
    } catch (error) {
      console.error('Save error:', error);
      alert('Erro ao guardar alterações localmente.');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmTransfer = async (transferToRoulote: boolean) => {
    setIsSaving(true);
    await new Promise(resolve => setTimeout(resolve, 800));

    try {
      // 1. Save Casa changes (decreases)
      localStorage.setItem(`${STORAGE_KEY_PREFIX}casa`, JSON.stringify(draftProducts));
      setProducts(draftProducts);

      // 2. If transfer is requested, update Roulote too
      if (transferToRoulote) {
        const decreases = changes.filter(c => c.newStock < c.oldStock);
        const updatedRoulote = rouloteProductsForTransfer.map(p => {
          const change = decreases.find(d => d.productId === p.id);
          if (change) {
            const delta = change.oldStock - change.newStock;
            return { ...p, stock: p.stock + delta };
          }
          return p;
        });
        localStorage.setItem(`${STORAGE_KEY_PREFIX}roulote`, JSON.stringify(updatedRoulote));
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

  const resetToInitial = () => {
    if (confirm(`Tem a certeza que deseja repor o stock inicial de ${activeLocation === 'roulote' ? 'Roulote' : 'Casa'}? Todos os dados atuais deste local serão perdidos.`)) {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}${activeLocation}`);
      setProducts(INITIAL_PRODUCTS);
      setDraftProducts(INITIAL_PRODUCTS);
      setLastSync(new Date());
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans">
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
            onClick={() => setActiveLocation('roulote')}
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
            onClick={() => setActiveLocation('casa')}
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
        <div className="max-w-7xl mx-auto px-1 sm:px-4 grid grid-cols-3 w-full">
          <button
            onClick={() => setActiveCategory('geral')}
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
                <AlertTriangle className="w-3 h-3 text-amber-500 fill-amber-500/10 shrink-0" title="Alerta de stock baixo nesta página" />
              )}
            </span>
          </button>

          <button
            onClick={() => setActiveCategory('smoothies')}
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
                <AlertTriangle className="w-3 h-3 text-amber-500 fill-amber-500/10 shrink-0" title="Alerta de stock baixo nesta página" />
              )}
            </span>
          </button>

          <button
            onClick={() => setActiveCategory('granizados')}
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
                <AlertTriangle className="w-3 h-3 text-amber-500 fill-amber-500/10 shrink-0" title="Alerta de stock baixo nesta página" />
              )}
            </span>
          </button>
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
            {currentList.map((product: Product) => (
              <ProductCard
                key={product.id}
                product={product}
                isEditing={isEditing}
                onStockChange={handleStockChange}
                onToggleActive={handleToggleActive}
              />
            ))}
          </div>
        )}
      </main>

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={isConfirming}
        changes={changes}
        onConfirm={handleSave}
        onCancel={() => setIsConfirming(false)}
        isSaving={isSaving}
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
