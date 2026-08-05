/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { Product } from './src/types';
import { INITIAL_PRODUCTS } from './src/data/products';

const PORT = 3000;
const STOCK_FILE_PATH = path.join(process.cwd(), 'stock.json');

export interface StockData {
  roulote: Product[];
  casa: Product[];
}

/**
 * 1. Function to READ stock.json on server startup.
 * If file does not exist, uses initial products as default and creates stock.json.
 */
function loadStockFromFile(): StockData {
  try {
    if (fs.existsSync(STOCK_FILE_PATH)) {
      const fileContent = fs.readFileSync(STOCK_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(fileContent);

      const ensureProducts = (savedList: Product[] = []): Product[] => {
        const savedMap = new Map((savedList || []).map(p => [p.id, p]));
        return INITIAL_PRODUCTS.map(initial => {
          const saved = savedMap.get(initial.id);
          return {
            ...initial,
            stock: saved && saved.stock !== undefined ? saved.stock : initial.stock,
            active: saved && saved.active !== undefined ? saved.active : initial.active,
          };
        });
      };

      const loadedData: StockData = {
        roulote: ensureProducts(parsed?.roulote),
        casa: ensureProducts(parsed?.casa),
      };

      console.log('Stock successfully loaded from stock.json');
      return loadedData;
    }
  } catch (error) {
    console.error('Error reading stock.json:', error);
  }

  console.log('stock.json not found or invalid. Initializing default stock and saving stock.json.');
  const defaultData: StockData = {
    roulote: INITIAL_PRODUCTS,
    casa: INITIAL_PRODUCTS,
  };
  saveStockToFile(defaultData);
  return defaultData;
}

/**
 * 2. Function to WRITE to stock.json whenever stock is modified.
 */
function saveStockToFile(data: StockData): void {
  try {
    fs.writeFileSync(STOCK_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    console.log('Stock successfully saved to stock.json');
  } catch (error) {
    console.error('Error saving stock to stock.json:', error);
  }
}

// In-memory stock state initialized from stock.json
let currentStockData: StockData = loadStockFromFile();

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT']
    }
  });

  app.use(express.json());

  // Broadcast real-time stock update to all connected WebSocket clients
  const broadcastStock = () => {
    io.emit('stock_updated', currentStockData);
  };

  // --- HTTP REST ENDPOINTS ---

  // GET /api/stock -> Get full stock data for both locations
  app.get('/api/stock', (_req, res) => {
    res.json(currentStockData);
  });

  // POST /api/stock/update -> Update stock for a specific location ('roulote' or 'casa')
  app.post('/api/stock/update', (req, res) => {
    const { location, products } = req.body;
    if (location === 'roulote' || location === 'casa') {
      currentStockData[location] = products;
      
      // Save to stock.json immediately after modifying state
      saveStockToFile(currentStockData);
      
      // Real-time broadcast
      broadcastStock();
      return res.json({ success: true, data: currentStockData });
    }
    return res.status(400).json({ error: 'Invalid location' });
  });

  // POST /api/stock/transfer -> Transfer stock from Casa to Roulote
  app.post('/api/stock/transfer', (req, res) => {
    const { casaProducts, rouloteProducts } = req.body;
    if (casaProducts && rouloteProducts) {
      currentStockData.casa = casaProducts;
      currentStockData.roulote = rouloteProducts;

      // Save to stock.json immediately after modifying state
      saveStockToFile(currentStockData);

      // Real-time broadcast
      broadcastStock();
      return res.json({ success: true, data: currentStockData });
    }
    return res.status(400).json({ error: 'Invalid transfer payload' });
  });

  // POST /api/stock/toggle-active -> Toggle active/inactive status of a product
  app.post('/api/stock/toggle-active', (req, res) => {
    const { location, id } = req.body;
    if ((location === 'roulote' || location === 'casa') && id) {
      currentStockData[location] = currentStockData[location].map(p => {
        if (p.id === id) {
          return { ...p, active: p.active === false ? true : false };
        }
        return p;
      });

      // Save to stock.json immediately after modifying state
      saveStockToFile(currentStockData);

      // Real-time broadcast
      broadcastStock();
      return res.json({ success: true, data: currentStockData });
    }
    return res.status(400).json({ error: 'Invalid payload' });
  });

  // POST /api/stock/reset -> Reset stock of a location to initial defaults
  app.post('/api/stock/reset', (req, res) => {
    const { location } = req.body;
    if (location === 'roulote' || location === 'casa') {
      currentStockData[location] = INITIAL_PRODUCTS;

      // Save to stock.json immediately after modifying state
      saveStockToFile(currentStockData);

      // Real-time broadcast
      broadcastStock();
      return res.json({ success: true, data: currentStockData });
    }
    return res.status(400).json({ error: 'Invalid location' });
  });

  // --- WEBSOCKET EVENT HANDLERS (SOCKET.IO) ---
  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    
    // Immediately send latest stock state upon client connection
    socket.emit('stock_updated', currentStockData);

    // Event: Client updates stock
    socket.on('update_stock', (data: { location: 'roulote' | 'casa'; products: Product[] }) => {
      if (data.location === 'roulote' || data.location === 'casa') {
        currentStockData[data.location] = data.products;

        // Save to stock.json immediately after modifying state
        saveStockToFile(currentStockData);

        // Real-time broadcast
        broadcastStock();
      }
    });

    // Event: Client transfers stock
    socket.on('transfer_stock', (data: { casaProducts: Product[]; rouloteProducts: Product[] }) => {
      if (data.casaProducts && data.rouloteProducts) {
        currentStockData.casa = data.casaProducts;
        currentStockData.roulote = data.rouloteProducts;

        // Save to stock.json immediately after modifying state
        saveStockToFile(currentStockData);

        // Real-time broadcast
        broadcastStock();
      }
    });

    // Event: Client resets stock
    socket.on('reset_stock', (data: { location: 'roulote' | 'casa' }) => {
      if (data.location === 'roulote' || data.location === 'casa') {
        currentStockData[data.location] = INITIAL_PRODUCTS;

        // Save to stock.json immediately after modifying state
        saveStockToFile(currentStockData);

        // Real-time broadcast
        broadcastStock();
      }
    });

    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
  });

  // --- VITE MIDDLEWARE SETUP ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
