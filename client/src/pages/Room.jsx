import React, { useEffect, useRef, useState } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import { MonitorUp, Users, MessageSquare, Maximize, ScreenShare, Copy, Check } from 'lucide-react';
import './Room.css';

const SOCKET_SERVER_URL = 'https://watchtogether-backend-qprd.onrender.com';

const Room = () => {
  const { roomId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const userName = location.state?.userName || 'Guest';
  const isHostInitial = location.state?.isHost || false;

  const [isHost, setIsHost] = useState(isHostInitial);
  const [users, setUsers] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [streamActive, setStreamActive] = useState(false);
  const [copied, setCopied] = useState(false);
  
  const videoRef = useRef(null);
  const socketRef = useRef(null);
  const peersRef = useRef({}); 
  const streamRef = useRef(null);

  const handleCopyInvite = () => {
    const inviteUrl = `${window.location.origin}?room=${roomId}`;
    navigator.clipboard.writeText(inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  useEffect(() => {
    socketRef.current = io(SOCKET_SERVER_URL);

    socketRef.current.emit('join-room', roomId, userName);

    socketRef.current.on('room-users', (usersInRoom) => {
      setUsers(usersInRoom);
      const hostUser = usersInRoom[0];
      if (hostUser && hostUser.id === socketRef.current.id) {
         setIsHost(true);
      } else {
         setIsHost(false);
      }
    });

    socketRef.current.on('user-connected', (userId, newUserName) => {
      setUsers(prev => [...prev, { id: userId, name: newUserName }]);
      if (isHost && streamRef.current) {
        createPeerConnection(userId, streamRef.current, true);
      }
    });

    socketRef.current.on('user-disconnected', (userId) => {
      setUsers(prev => prev.filter(u => u.id !== userId));
      if (peersRef.current[userId]) {
        peersRef.current[userId].close();
        delete peersRef.current[userId];
      }
    });

    socketRef.current.on('host-changed', (newHostId) => {
      if (socketRef.current.id === newHostId) {
        setIsHost(true);
      }
    });

    socketRef.current.on('offer', async (payload) => {
      const pc = createPeerConnection(payload.caller, null, false);
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socketRef.current.emit('answer', {
        target: payload.caller,
        caller: socketRef.current.id,
        sdp: pc.localDescription
      });
    });

    socketRef.current.on('answer', async (payload) => {
      const pc = peersRef.current[payload.caller];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      }
    });

    socketRef.current.on('ice-candidate', async (payload) => {
      const pc = peersRef.current[payload.caller];
      if (pc) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      }
    });

    socketRef.current.on('chat-message', (msg) => {
      setChatMessages(prev => [...prev, msg]);
    });

    return () => {
      socketRef.current.disconnect();
      Object.values(peersRef.current).forEach(pc => pc.close());
    };
  }, [roomId, userName, isHost]);

  const createPeerConnection = (targetUserId, stream, isInitiator) => {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' }
      ]
    });

    peersRef.current[targetUserId] = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current.emit('ice-candidate', {
          target: targetUserId,
          caller: socketRef.current.id,
          candidate: event.candidate
        });
      }
    };

    if (stream) {
      stream.getTracks().forEach(track => {
        pc.addTrack(track, stream);
      });
    }

    pc.ontrack = (event) => {
      if (videoRef.current && !isHost) {
        videoRef.current.srcObject = event.streams[0];
        setStreamActive(true);
      }
    };

    if (isInitiator) {
      pc.createOffer().then(offer => {
        return pc.setLocalDescription(offer);
      }).then(() => {
        socketRef.current.emit('offer', {
          target: targetUserId,
          caller: socketRef.current.id,
          sdp: pc.localDescription
        });
      });
    }

    return pc;
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const fileUrl = URL.createObjectURL(file);
    if (videoRef.current) {
      videoRef.current.src = fileUrl;
      setStreamActive(true);
      
      videoRef.current.play().catch(e => console.error("Play error:", e));
      
      videoRef.current.onplaying = () => {
        if (!streamRef.current) {
          setTimeout(() => {
            if (streamRef.current) return;
            
            let stream = new MediaStream();
            let rawStream;
            
            if (videoRef.current.captureStream) {
              rawStream = videoRef.current.captureStream();
            } else if (videoRef.current.mozCaptureStream) {
              rawStream = videoRef.current.mozCaptureStream();
            }

            if (rawStream) {
              rawStream.getAudioTracks().forEach(t => stream.addTrack(t));

              const canvas = document.createElement('canvas');
              canvas.width = videoRef.current.videoWidth || 1280;
              canvas.height = videoRef.current.videoHeight || 720;
              const ctx = canvas.getContext('2d');

              const drawFrame = () => {
                if (videoRef.current && !videoRef.current.paused && !videoRef.current.ended) {
                  try {
                    if (videoRef.current.videoWidth > 0 && canvas.width !== videoRef.current.videoWidth) {
                      canvas.width = videoRef.current.videoWidth;
                      canvas.height = videoRef.current.videoHeight;
                    }
                    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
                  } catch (e) {
                    console.error("Canvas draw error", e);
                  }
                }
                requestAnimationFrame(drawFrame);
              };
              drawFrame();

              const canvasStream = canvas.captureStream(30);
              const videoTracks = canvasStream.getVideoTracks();
              if (videoTracks.length > 0) {
                 stream.addTrack(videoTracks[0]);
              }
            } else {
               stream = rawStream; 
            }

            streamRef.current = stream;
            
            const otherUsers = users.filter(u => u.id !== socketRef.current.id);
            otherUsers.forEach(user => {
              createPeerConnection(user.id, stream, true);
            });
          }, 1000);
        }
      };
    }
  };

  const handleScreenShare = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setStreamActive(true);
      }
      
      streamRef.current = stream;
      
      const otherUsers = users.filter(u => u.id !== socketRef.current.id);
      otherUsers.forEach(user => {
        createPeerConnection(user.id, stream, true);
      });

      stream.getVideoTracks()[0].onended = () => {
        setStreamActive(false);
        streamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
      };
    } catch (err) {
      console.error("Error sharing screen: ", err);
    }
  };

  const sendChatMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    
    socketRef.current.emit('chat-message', {
      roomId,
      senderName: userName,
      message: chatInput
    });
    setChatInput('');
  };

  const leaveRoom = () => {
    navigate('/');
  };

  const toggleFullScreen = () => {
    if (videoRef.current) {
      if (!document.fullscreenElement) {
        videoRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
      } else {
        document.exitFullscreen();
      }
    }
  };

  return (
    <div className="room-container">
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>Room {roomId}</h2>
          <button
            onClick={handleCopyInvite}
            className="btn"
            style={{ marginTop: '8px', width: '100%', backgroundColor: copied ? '#23a559' : '#5865F2', fontSize: '13px' }}
          >
            {copied ? <><Check size={14} /> Copied!</> : <><Copy size={14} /> Copy Invite Link</>}
          </button>
        </div>
        
        <div className="users-list">
          <div className="section-title">
            <Users size={14} /> 
            <span>Online — {users.length}</span>
          </div>
          {users.map((user, idx) => (
            <div key={user.id} className="user-item">
              <div className="avatar">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <span className="user-name">
                {user.name} {user.id === socketRef.current?.id ? '(You)' : ''}
              </span>
              {idx === 0 && <span className="host-badge">HOST</span>}
            </div>
          ))}
        </div>
        
        <div className="user-controls">
           <button className="btn btn-danger" onClick={leaveRoom} style={{width: '100%'}}>Leave</button>
        </div>
      </div>

      <div className="main-content">
        <div className="video-section">
          {isHost && (
            <div className="host-tools">
              <div className="host-controls">
                <input 
                  type="file" 
                  accept="video/*" 
                  id="video-upload" 
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                <label htmlFor="video-upload" className="btn">
                  <MonitorUp size={16} /> Select Local Video
                </label>
                <span className="helper-text">You are the host. Stream to everyone in the room.</span>
              </div>
              <div className="host-controls">
                 <button className="btn" onClick={handleScreenShare} style={{backgroundColor: '#23a559'}}>
                   <ScreenShare size={16} /> Share Screen Instead
                 </button>
              </div>
            </div>
          )}
          
          <div className="video-container">
            <video 
              ref={videoRef}
              controls={true} 
              autoPlay 
              playsInline
              className="main-video"
            />
            {!streamActive && (
              <div className="waiting-message">
                {isHost ? 'Select a video to start streaming...' : 'Waiting for host to stream a video...'}
              </div>
            )}
            {streamActive && (
              <button className="fullscreen-btn" onClick={toggleFullScreen} title="Full Screen">
                <Maximize size={20} />
              </button>
            )}
          </div>
        </div>

        <div className="chat-section">
          <div className="chat-header">
            <MessageSquare size={18} />
            <h3>Chat</h3>
          </div>
          
          <div className="chat-messages">
            {chatMessages.map((msg, idx) => (
              <div key={idx} className="message">
                <div className="msg-header">
                  <span className="msg-sender">{msg.senderName}</span>
                  <span className="msg-time">{new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                </div>
                <div className="msg-content">{msg.message}</div>
              </div>
            ))}
          </div>
          
          <form className="chat-input-area" onSubmit={sendChatMessage}>
            <input 
              type="text" 
              className="input-field" 
              placeholder={`Message Room ${roomId}...`}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
          </form>
        </div>
      </div>
    </div>
  );
};

export default Room;
