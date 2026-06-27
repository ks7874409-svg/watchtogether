import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Video, Users } from 'lucide-react';
import './Home.css';

const Home = () => {
  const [roomId, setRoomId] = useState('');
  const [userName, setUserName] = useState('');
  const navigate = useNavigate();

  // Auto-fill room ID if invite link is used
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get('room');
    if (inviteRoom) setRoomId(inviteRoom);
  }, []);

  const handleCreateRoom = () => {
    if (!userName.trim()) {
      alert("Please enter a username");
      return;
    }
    const newRoomId = Math.random().toString(36).substring(2, 9);
    navigate(`/room/${newRoomId}`, { state: { userName, isHost: true } });
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    if (!userName.trim()) {
      alert("Please enter a username");
      return;
    }
    if (!roomId.trim()) {
      alert("Please enter a room ID");
      return;
    }
    navigate(`/room/${roomId}`, { state: { userName, isHost: false } });
  };

  return (
    <div className="home-container">
      <div className="home-card">
        <div className="home-header">
          <Video className="home-icon" size={48} />
          <h1>Watch Together</h1>
          <p>Stream offline videos with online friends</p>
        </div>

        <div className="home-form">
          <div className="form-group">
            <label>DISPLAY NAME</label>
            <input 
              type="text" 
              className="input-field" 
              placeholder="How do you want to be called?" 
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
            />
          </div>

          <div className="divider">
            <span>OR</span>
          </div>

          <button className="btn btn-create" onClick={handleCreateRoom}>
            <Users size={18} />
            Create a New Room
          </button>

          <form onSubmit={handleJoinRoom} className="join-section">
            <div className="form-group">
              <label>INVITE LINK / ROOM ID</label>
              <div className="join-input-group">
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Enter Room ID or paste invite link" 
                  value={roomId}
                  onChange={(e) => {
                    // Support pasting full invite URL or just room ID
                    const val = e.target.value;
                    try {
                      const url = new URL(val);
                      const room = url.searchParams.get('room');
                      if (room) { setRoomId(room); return; }
                    } catch {}
                    setRoomId(val);
                  }}
                />
                <button type="submit" className="btn">Join</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Home;
