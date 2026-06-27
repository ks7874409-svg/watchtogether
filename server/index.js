const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3001;

// Keep track of rooms and users
const rooms = {};

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join-room', (roomId, userName) => {
    socket.join(roomId);
    
    if (!rooms[roomId]) {
      rooms[roomId] = { host: socket.id, users: [] };
    }
    
    rooms[roomId].users.push({ id: socket.id, name: userName });
    
    console.log(`User ${userName} (${socket.id}) joined room ${roomId}`);
    
    // Notify others in room
    socket.to(roomId).emit('user-connected', socket.id, userName);
    
    // Send current users to the new user
    socket.emit('room-users', rooms[roomId].users);
  });

  socket.on('offer', (payload) => {
    io.to(payload.target).emit('offer', payload);
  });

  socket.on('answer', (payload) => {
    io.to(payload.target).emit('answer', payload);
  });

  socket.on('ice-candidate', (payload) => {
    io.to(payload.target).emit('ice-candidate', payload);
  });

  socket.on('chat-message', (payload) => {
    io.to(payload.roomId).emit('chat-message', {
      senderId: socket.id,
      senderName: payload.senderName,
      message: payload.message,
      timestamp: new Date().toISOString()
    });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    for (const roomId in rooms) {
      const room = rooms[roomId];
      const index = room.users.findIndex(u => u.id === socket.id);
      if (index !== -1) {
        const user = room.users[index];
        room.users.splice(index, 1);
        socket.to(roomId).emit('user-disconnected', socket.id, user.name);
        
        if (room.users.length === 0) {
          delete rooms[roomId]; // Clean up empty rooms
        } else if (room.host === socket.id) {
          room.host = room.users[0].id;
          io.to(roomId).emit('host-changed', room.host);
        }
        break;
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Signaling server listening on port ${PORT}`);
});
