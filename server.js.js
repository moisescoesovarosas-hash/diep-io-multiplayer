const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 2 * 1024 * 1024
});

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin123';

app.use(express.static(path.join(__dirname, 'public')));

const roomState = {
  botCount: 10,
  floorImg: null,
  shapeImgs: {
    square: null,
    triangle: null,
    pentagon: null,
    octagon: null,
    decagon: null,
    titan: null,
    bot: null
  },
  players: {}
};

io.on('connection', (socket) => {
  const providedKey = socket.handshake.auth && socket.handshake.auth.adminKey;
  const queryKey = socket.handshake.query && socket.handshake.query.admin;
  const isAdmin = (providedKey === ADMIN_KEY) || (queryKey === ADMIN_KEY);

  roomState.players[socket.id] = {
    id: socket.id,
    name: 'Jugador',
    x: 1600 + (Math.random() - 0.5) * 400,
    y: 1600 + (Math.random() - 0.5) * 400,
    angle: 0,
    level: 1,
    score: 0,
    tankId: 'basic',
    tankImg: null
  };

  socket.emit('init_role', {
    isAdmin,
    id: socket.id,
    botCount: roomState.botCount,
    floorImg: roomState.floorImg,
    shapeImgs: roomState.shapeImgs,
    players: roomState.players
  });

  socket.broadcast.emit('player_joined', roomState.players[socket.id]);

  // Cualquier jugador puede subir SOLO la foto de su propio tanque
  socket.on('player_tank_img', (dataUrl) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return;
    if (dataUrl.length > 1_500_000) return;
    const p = roomState.players[socket.id];
    if (!p) return;
    p.tankImg = dataUrl;
    io.emit('player_tank_img', { id: socket.id, tankImg: dataUrl });
  });

  socket.on('player_state', (state) => {
    const p = roomState.players[socket.id];
    if (!p || !state) return;
    p.name = String(state.name || p.name).slice(0, 16);
    p.x = Number(state.x) || p.x;
    p.y = Number(state.y) || p.y;
    p.angle = Number(state.angle) || 0;
    p.level = Number(state.level) || 1;
    p.score = Number(state.score) || 0;
    p.tankId = String(state.tankId || 'basic');
    socket.broadcast.emit('player_state', p);
  });

  // Acciones exclusivas de ADMIN
  socket.on('admin_set_floor', (dataUrl) => {
    if (!isAdmin) return;
    if (dataUrl !== null && (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/'))) return;
    roomState.floorImg = dataUrl;
    io.emit('room_floor', dataUrl);
  });

  socket.on('admin_set_shape_img', ({ kind, dataUrl }) => {
    if (!isAdmin) return;
    if (!Object.prototype.hasOwnProperty.call(roomState.shapeImgs, kind)) return;
    if (dataUrl !== null && (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/'))) return;
    roomState.shapeImgs[kind] = dataUrl;
    io.emit('room_shape_img', { kind, dataUrl });
  });

  socket.on('admin_set_config', (cfg) => {
    if (!isAdmin || !cfg) return;
    if (typeof cfg.botCount === 'number') {
      roomState.botCount = Math.max(0, Math.min(25, Math.floor(cfg.botCount)));
      io.emit('room_config', { botCount: roomState.botCount });
    }
  });

  socket.on('admin_reset_room', () => {
    if (!isAdmin) return;
    roomState.floorImg = null;
    for (const k of Object.keys(roomState.shapeImgs)) roomState.shapeImgs[k] = null;
    io.emit('room_reset');
  });

  socket.on('disconnect', () => {
    delete roomState.players[socket.id];
    io.emit('player_left', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});