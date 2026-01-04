
import React, { useState, useEffect, useRef, useCallback } from 'react';

// --- Sound Synthesis Utility ---

class SoundEngine {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playJump() {
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(150, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(600, this.ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.1);
  }

  playGameOver() {
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, this.ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(40, this.ctx.currentTime + 0.5);
    gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.5);
  }
}

const sounds = new SoundEngine();

// --- Mini Game Component ---

const LINGO = [
  "Cupsey bundle", "Rug", "Cabal P&D", "jeet dev", "NN", "FSH", 
  "lexapro is in", "scooter FUD"
];

type ObstacleType = 'ground' | 'platform';

interface Obstacle {
  id: number;
  x: number;
  type: ObstacleType;
  label: string;
  yOffset?: number; 
  phase?: number;   
}

const GAME_SPEED = 0.22; 
const INITIAL_JUMP_FORCE = -15.5; 
const GRAVITY = 0.95; 
const FALL_MULTIPLIER = 2.6; 
const STAGE_HEIGHT = 350; 
const COYOTE_TIME_LIMIT = 120; // ms
const JUMP_BUFFER_LIMIT = 150; // ms

const ReverseRunner: React.FC = () => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [playerY, setPlayerY] = useState(0);
  const [isJumping, setIsJumping] = useState(false);
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [animFrame, setAnimFrame] = useState(0);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const obstacleIdRef = useRef(0);
  
  const playerYRef = useRef(0);
  const playerVelRef = useRef(0);
  const isJumpPressedRef = useRef(false);
  const isGroundedRef = useRef(true);
  const lastGroundedTime = useRef(0);
  const jumpBufferTriggeredTime = useRef(0);

  // Visibility detection
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const spawnObstacle = useCallback(() => {
    if (gameOver || !isPlaying) return;
    
    obstacleIdRef.current += 1;
    const type: ObstacleType = Math.random() > 0.65 ? 'platform' : 'ground';
    const label = LINGO[Math.floor(Math.random() * LINGO.length)];
    
    setObstacles(prev => [...prev, { 
      id: obstacleIdRef.current, 
      x: -150, 
      type, 
      label,
      yOffset: type === 'platform' ? 120 : 0,
      phase: Math.random() * Math.PI * 2
    }]);
  }, [gameOver, isPlaying]);

  const stopGame = useCallback(() => {
    setIsPlaying(false);
    setGameOver(false);
    setObstacles([]);
    if (requestRef.current) cancelAnimationFrame(requestRef.current);
  }, []);

  const resetGame = useCallback(() => {
    setObstacles([]);
    setPlayerY(0);
    playerYRef.current = 0;
    playerVelRef.current = 0;
    setIsJumping(false);
    setScore(0);
    setGameOver(false);
    setIsPlaying(true);
    isGroundedRef.current = true;
    lastGroundedTime.current = performance.now();
    jumpBufferTriggeredTime.current = 0;
  }, []);

  const triggerJump = useCallback(() => {
    const now = performance.now();
    const canJump = isGroundedRef.current || (now - lastGroundedTime.current < COYOTE_TIME_LIMIT);
    
    if (canJump) {
      playerVelRef.current = INITIAL_JUMP_FORCE;
      isGroundedRef.current = false;
      lastGroundedTime.current = 0; 
      setIsJumping(true);
      sounds.playJump();
    } else {
      jumpBufferTriggeredTime.current = now;
    }
  }, []);

  const handleStartJump = useCallback((e?: React.SyntheticEvent) => {
    if (e && 'stopPropagation' in e) e.stopPropagation();

    if (!isPlaying || gameOver) {
      resetGame();
      // Snap jump on initial click
      setTimeout(() => {
        playerVelRef.current = INITIAL_JUMP_FORCE;
        isGroundedRef.current = false;
        setIsJumping(true);
        sounds.playJump();
      }, 0);
    } else {
      triggerJump();
    }
    isJumpPressedRef.current = true;
  }, [isPlaying, gameOver, resetGame, triggerJump]);

  const handleEndJump = useCallback(() => {
    isJumpPressedRef.current = false;
  }, []);

  // Game Loop
  const update = useCallback((time: number) => {
    if (!lastTimeRef.current) lastTimeRef.current = time;
    const deltaTime = Math.min(time - lastTimeRef.current, 32); 
    lastTimeRef.current = time;

    if (isVisible && isPlaying && !gameOver) {
      setAnimFrame(Math.floor(time / 70) % 4);

      const playerXPos = 800; 
      let onPlatform = false;
      let platformY = 0;

      setObstacles(prev => {
        const nextObstacles = prev.map(o => {
          let nextX = o.x + GAME_SPEED * deltaTime;
          let nextYOffset = o.yOffset;
          if (o.type === 'platform') {
            nextYOffset = 120 + Math.sin((time / 1000) * 1.5 + (o.phase || 0)) * 35;
            const hDist = Math.abs(nextX - playerXPos);
            if (hDist < 70) {
              const vDist = playerYRef.current - nextYOffset;
              if (playerVelRef.current >= 0 && vDist >= -18 && vDist <= 25) {
                 onPlatform = true;
                 platformY = nextYOffset;
              }
            }
          }
          return { ...o, x: nextX, yOffset: nextYOffset };
        }).filter(o => o.x < 1200);

        for (const o of nextObstacles) {
          const hDistance = Math.abs(o.x - playerXPos);
          if (hDistance < 38) {
            if (o.type === 'ground') {
               const vDist = Math.abs(playerYRef.current - 0);
               if (vDist < 45) {
                 setGameOver(true);
                 sounds.playGameOver();
               }
            }
          }
        }
        return nextObstacles;
      });

      if (!onPlatform) {
        let currentGrav = GRAVITY;
        if (playerVelRef.current > 0) {
          currentGrav *= FALL_MULTIPLIER;
        } else if (playerVelRef.current < 0 && !isJumpPressedRef.current) {
          currentGrav *= 3.2; 
        }
        playerVelRef.current += currentGrav;
      } else {
        if (!isGroundedRef.current) {
          if (time - jumpBufferTriggeredTime.current < JUMP_BUFFER_LIMIT) {
            playerVelRef.current = INITIAL_JUMP_FORCE;
            isGroundedRef.current = false;
            setIsJumping(true);
            sounds.playJump();
            jumpBufferTriggeredTime.current = 0;
          } else {
            isGroundedRef.current = true;
            setIsJumping(false);
            playerVelRef.current = 0; // Strictly zero velocity on platform
          }
        }
        playerYRef.current = platformY;
        lastGroundedTime.current = time;
      }

      playerYRef.current -= playerVelRef.current;
      
      if (playerYRef.current <= 0) {
        playerYRef.current = 0;
        if (!isGroundedRef.current) {
          if (time - jumpBufferTriggeredTime.current < JUMP_BUFFER_LIMIT) {
            playerVelRef.current = INITIAL_JUMP_FORCE;
            isGroundedRef.current = false;
            setIsJumping(true);
            sounds.playJump();
            jumpBufferTriggeredTime.current = 0;
          } else {
            playerVelRef.current = 0; // Strictly zero velocity on ground
            isGroundedRef.current = true;
            setIsJumping(false);
          }
        }
        lastGroundedTime.current = time;
      } else if (playerYRef.current >= STAGE_HEIGHT) {
        playerYRef.current = STAGE_HEIGHT;
        playerVelRef.current = Math.max(0, playerVelRef.current);
      }

      setPlayerY(playerYRef.current);

      if (Math.random() < 0.022) {
        spawnObstacle();
      }
      
      setScore(s => {
        const newScore = s + 1;
        if (newScore > highScore) setHighScore(newScore);
        return newScore;
      });
    }

    requestRef.current = requestAnimationFrame(update);
  }, [isPlaying, gameOver, spawnObstacle, highScore, isVisible]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(update);
    return () => cancelAnimationFrame(requestRef.current!);
  }, [update]);

  // Procedural squash and stretch - clamped to prevent thinning when untouched
  // We use Math.max/min to ensure scale doesn't become inverted or too extreme
  const currentVel = playerVelRef.current;
  const stretchY = Math.min(1.4, Math.max(0.8, 1 + (Math.abs(currentVel) * 0.015)));
  const squashX = Math.min(1.1, Math.max(0.7, 1 - (Math.abs(currentVel) * 0.01)));
  
  const legOffset1 = isJumping ? 0 : Math.sin(animFrame * (Math.PI / 2)) * 9;
  const legOffset2 = isJumping ? 0 : Math.cos(animFrame * (Math.PI / 2)) * 9;
  const torsoBob = isJumping ? 0 : Math.sin(animFrame * Math.PI) * 4;

  return (
    <div 
      ref={containerRef} 
      onMouseDown={(e) => handleStartJump(e)}
      onMouseUp={handleEndJump}
      onMouseLeave={handleEndJump}
      onTouchStart={(e) => { e.preventDefault(); handleStartJump(); }}
      onTouchEnd={(e) => { e.preventDefault(); handleEndJump(); }}
      className="terminal-window mb-8 border-4 border-white bg-black h-[600px] sm:h-[450px] relative overflow-hidden flex flex-col transition-all shadow-[12px_12px_0px_#ffdf00] cursor-pointer touch-none"
    >
      <div className="terminal-header flex justify-between items-center bg-white text-black p-1 px-3 text-[10px] font-black uppercase z-[60]">
        <div className="flex gap-4 items-center">
          <span>[ REVERSE_RUNNER_MOBILE_OPT ]</span>
          {(isPlaying || gameOver) && (
            <button 
              onClick={(e) => { e.stopPropagation(); stopGame(); }}
              className="bg-red-600 text-white px-2 py-0.5 hover:bg-black transition-colors border border-black text-[8px] font-bold"
            >
              QUIT
            </button>
          )}
          {!isVisible && isPlaying && !gameOver && <span className="text-black bg-yellow-400 px-1 font-bold">PAUSED</span>}
        </div>
        <div className="flex gap-4 items-center">
          <div className="bg-blue-600 text-white px-2 py-0.5 flex gap-2">
            <span className="opacity-70">MAX:</span>
            <span>{highScore.toString().padStart(6, '0')}</span>
          </div>
          <div className="bg-black text-[#ffdf00] px-2 py-0.5 flex gap-2 border border-white/20">
            <span className="opacity-70">CUR:</span>
            <span className="font-bold">{score.toString().padStart(6, '0')}</span>
          </div>
        </div>
      </div>

      {!isPlaying && !gameOver && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/95 backdrop-blur-md border-4 border-white/10 m-2 text-center p-4">
          <p className="text-[#ffdf00] font-black text-4xl sm:text-6xl mb-4 italic tracking-tighter drop-shadow-lg animate-pulse uppercase">Inverse_Control</p>
          <div className="bg-white/5 border-2 border-white/20 p-6 mb-8 w-full max-w-sm">
             <div className="grid grid-cols-1 gap-2 text-left">
                <p className="text-white text-[10px] uppercase font-bold flex justify-between"><span>MOBILE:</span> <span className="text-red-500">FULL_VERT_SYNC</span></p>
                <p className="text-white text-[10px] uppercase font-bold flex justify-between"><span>JUMP:</span> <span className="text-yellow-500">TOUCH_AND_HOLD</span></p>
             </div>
          </div>
          <button 
            onClick={(e) => { e.stopPropagation(); handleStartJump(); }} 
            className="brutalist-button px-12 py-6 font-black text-2xl uppercase shadow-[12px_12px_0px_white] hover:bg-white hover:text-black transition-all"
          >
            START_INVERSION
          </button>
        </div>
      )}

      {gameOver && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-red-600/95 text-white p-6 text-center">
          <div className="animate-[glitch-hard_0.2s_infinite]">
            <p className="text-6xl sm:text-8xl font-black mb-1 italic tracking-tighter">LIQUIDATED</p>
            <p className="text-xl sm:text-3xl font-mono mb-8 uppercase border-y-4 border-white py-2">FINAL_SCORE: {score}</p>
          </div>
          <button 
            onClick={(e) => { e.stopPropagation(); handleStartJump(); }} 
            className="bg-black text-[#ffdf00] border-4 border-white px-12 py-6 font-black text-2xl uppercase hover:scale-105 transition-transform shadow-[10px_10px_0px_#000]"
          >
            RE_INITIALIZE
          </button>
        </div>
      )}

      <div className="flex-1 relative bg-[rgba(10,20,80,0.4)]">
        <div className="absolute bottom-14 left-0 w-full h-1 bg-white/60 shadow-[0_0_20px_white]" />
        
        <div 
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{ 
            backgroundImage: 'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
            backgroundSize: '60px 60px',
            backgroundPosition: `${(score * 0.5) % 60}px center`
          }}
        />

        {/* Opposite Runner Sprite */}
        <div 
          className="absolute right-[20%] z-20"
          style={{ 
            bottom: `${56 + playerY + torsoBob}px`,
            transformOrigin: 'bottom center',
            transform: `scaleX(-1) scaleY(${stretchY}) scaleX(${squashX})`
          }}
        >
          <div className="relative">
             <div className="w-12 h-16 sm:w-14 sm:h-18 bg-[#ffdf00] border-4 border-black shadow-[10px_10px_0px_white] relative overflow-hidden">
                <div className="absolute top-3 left-2 w-3 h-3 bg-black" />
                <div className="absolute bottom-2 left-0 w-full h-1 bg-black/10" />
             </div>
             {/* Legs */}
             {!isJumping && (
               <>
                 <div className="absolute bottom-[-14px] left-2 w-4 h-9 bg-white border-2 border-black" style={{ transform: `translateY(${legOffset1}px)` }} />
                 <div className="absolute bottom-[-14px] right-2 w-4 h-9 bg-white border-2 border-black" style={{ transform: `translateY(${legOffset2}px)` }} />
               </>
             )}
             
             {isJumping && (
               <div className={`absolute bottom-[-30px] left-1/2 -translate-x-1/2 w-12 h-24 bg-cyan-400 opacity-20 blur-3xl animate-pulse`} />
             )}
          </div>
        </div>

        {/* Obstacles rendering */}
        {obstacles.map(o => (
          <div 
            key={o.id}
            className="absolute transition-none z-10"
            style={{ 
              left: `${(o.x / 1000) * 100}%`, 
              bottom: o.type === 'platform' ? `${56 + (o.yOffset || 0)}px` : '56px' 
            }}
          >
            {o.type === 'ground' ? (
              <div className="flex flex-col items-center">
                <div className="bg-white text-black text-[9px] font-black uppercase px-2 py-0.5 border-2 border-black mb-1 rotate-[-2deg] shadow-lg whitespace-nowrap">
                   {o.label}
                </div>
                <div className="w-12 h-12 bg-red-600 rotate-45 border-4 border-white shadow-xl" />
              </div>
            ) : (
               <div className="flex flex-col items-center">
                  <div className="bg-black text-[#ffdf00] text-[8px] font-black uppercase px-1 mb-1 border border-white whitespace-nowrap">
                    {o.label}
                  </div>
                  <div className="w-24 h-5 bg-cyan-500 border-2 border-white shadow-[0_0_20px_rgba(6,182,212,0.8)]" />
               </div>
            )}
          </div>
        ))}
      </div>
      
      <div className="absolute bottom-0 left-0 w-full h-14 bg-black border-t-4 border-white/10 px-4 sm:px-8 flex items-center justify-between text-[10px] font-mono text-white/50 z-[60]">
        <div className="flex gap-4 sm:gap-6">
          <span className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full animate-pulse bg-green-500`} /> 
            SYNC: OK
          </span>
          <span className="hidden sm:inline">PHYSICS_ENGINE: ACTIVE</span>
        </div>
        <div className="flex gap-4 items-center uppercase font-black italic">
          <span className="text-[#ffdf00]">TOUCH_SCREEN_TO_INVERSE_ALTITUDE</span>
        </div>
      </div>
    </div>
  );
};

// --- Main App Components ---

const Logo: React.FC<{ className?: string }> = ({ className }) => (
  <div className={`${className} flex-shrink-0 flex items-center justify-center`}>
    <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[4px_4px_0px_rgba(0,0,0,0.8)]">
      <path 
        className="draw-logo"
        d="M15,90 L25,55 L32,68 L48,32 L58,45 L72,12 L75,85 L35,85" 
        fill="none" 
        stroke="#ffdf00" 
        strokeWidth="6" 
        strokeLinecap="round" 
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

const Modal: React.FC<{ isOpen: boolean; onClose: () => void; content: string }> = ({ isOpen, onClose, content }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm transition-all duration-300">
      <div className="modal-enter terminal-window w-full max-w-lg bg-[#0044ff] border-4 border-white shadow-[15px_15px_0px_#ffdf00] md:shadow-[30px_30px_0px_#ffdf00]">
        <div className="terminal-header bg-white text-[#0044ff] font-black p-2 flex justify-between items-center text-[10px] md:text-xs">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 bg-red-600 rounded-full animate-pulse" />
            INVERSION_COMPLETE_RESULT
          </span>
          <button onClick={onClose} className="hover:bg-red-500 hover:text-white px-3 transition-colors duration-200">X</button>
        </div>
        <div className="p-4 md:p-8 space-y-4 md:space-y-6">
          <div className="bg-black text-[#ffdf00] p-4 md:p-6 font-mono text-sm md:text-2xl break-all border-4 border-dashed border-white/20 max-h-[40vh] overflow-y-auto shadow-inner">
            {content || "NULL_BUFFER"}
          </div>
          <div className="flex flex-col gap-3 md:gap-4">
            <button 
              onClick={copyToClipboard}
              className="brutalist-button w-full py-4 md:py-5 text-xl md:text-2xl font-black uppercase"
            >
              {copied ? 'BUFFER_SYNCED_OK' : 'COPY_TO_CLIPBOARD'}
            </button>
            <button 
              onClick={onClose}
              className="bg-white text-black py-2 font-bold uppercase border-2 border-black hover:bg-[#ffdf00] transition-colors duration-300 text-sm"
            >
              CLOSE_SIGNAL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Window: React.FC<{ title: string; children: React.ReactNode; className?: string; staggerClass?: string }> = ({ title, children, className, staggerClass }) => (
  <div className={`terminal-window animate-on-load ${staggerClass} mb-6 md:mb-8 ${className}`}>
    <div className="terminal-header border-b-2 border-[#0044ff]">
      <span className="truncate mr-2 flex items-center gap-1">
        <span className="w-2 h-2 bg-[#0044ff] opacity-50" />
        {title}
      </span>
      <div className="flex gap-2 md:gap-3 flex-shrink-0 opacity-50">
        <span>_</span>
        <span>[ ]</span>
        <span className="hover:text-red-500 transition-colors">X</span>
      </div>
    </div>
    <div className="p-4 md:p-6">
      {children}
    </div>
  </div>
);

const App: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const [time, setTime] = useState(new Date().toLocaleTimeString());
  
  const [reverseInput, setReverseInput] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [reversedContent, setReversedContent] = useState('');
  const [isMirrored, setIsMirrored] = useState(false);

  // Reveal Logic
  const [isGlitching, setIsGlitching] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const blackBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (isMirrored) {
      document.body.classList.add('mirrored-root');
    } else {
      document.body.classList.remove('mirrored-root');
    }
  }, [isMirrored]);

  // Scroll Reveal Implementation
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !isRevealed) {
            setIsGlitching(true);
            setTimeout(() => {
              setIsRevealed(true);
              setIsGlitching(false);
            }, 500); 
          }
        });
      },
      { threshold: 0.6 } 
    );

    if (blackBoxRef.current) {
      observer.observe(blackBoxRef.current);
    }

    return () => observer.disconnect();
  }, [isRevealed]);

  const handleInversion = () => {
    if (!reverseInput.trim()) return;
    const reversed = reverseInput.split('').reverse().join('');
    setReversedContent(reversed);
    setIsModalOpen(true);
  };

  const copyCA = () => {
    navigator.clipboard.writeText("2W1uC9APvpGGBrVSLii1aRNonyyqS38H3cz6okttpump");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen p-3 md:p-10 select-none pb-12 transition-all duration-700 relative overflow-hidden">
      
      {/* Mirror Toggle Floating Bubble */}
      <button 
        onClick={() => setIsMirrored(!isMirrored)}
        className={`fixed z-[300] bottom-24 right-8 w-16 h-16 bg-white border-4 border-black rounded-full flex items-center justify-center shadow-[6px_6px_0px_rgba(0,0,0,0.4)] hover:scale-110 active:scale-90 transition-all duration-300 floating-toggle ${isMirrored ? 'counter-mirror' : ''}`}
        title="Toggle Mirror Reality"
      >
        <div className={`w-[3px] h-10 bg-black transition-transform duration-700 ease-in-out ${isMirrored ? 'rotate-[450deg] scale-y-150' : ''}`}></div>
      </button>

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} content={reversedContent} />
      
      {/* Top Bar */}
      <div className="fixed top-0 left-0 w-full h-8 bg-white text-[#0044ff] flex items-center justify-between px-3 z-[100] border-b-2 border-black font-black text-[9px] md:text-[10px] uppercase overflow-hidden">
        <div className="flex gap-2 md:gap-4 shrink-0 items-center">
          <span className="hover:text-red-600 cursor-pointer transition-colors">DOING THE OPPOSITE THIS TIME</span>
          <span className="animate-pulse flex items-center gap-1 text-red-600">
            <span className="w-1.5 h-1.5 bg-red-600 rounded-full" />
            LIVE
          </span>
        </div>
        <div className="flex gap-2 md:gap-4 truncate">
          <span className="hidden sm:inline italic opacity-60">"DOWN IS THE NEW UP"</span>
          <span className="font-mono bg-[#0044ff] text-white px-2">{time}</span>
        </div>
      </div>

      <main className="max-w-[1200px] mx-auto mt-12 md:mt-16 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-12 mb-10 md:mb-16 items-start">
          
          {/* Left Column: Branding */}
          <div className="flex flex-col space-y-8 animate-on-load stagger-1">
            <div className="space-y-6">
              <div className="flex items-center justify-between w-full">
                <div className="border-2 border-white p-1 bg-[#0044ff] shadow-[6px_6px_0px_#ffdf00] inline-block transform hover:-rotate-1 transition-transform cursor-help">
                  <div className="bg-[#ffdf00] text-black font-black px-4 py-2 text-xs sm:text-sm md:text-lg italic tracking-tighter uppercase leading-none">
                    reverse the game
                  </div>
                </div>
                <a 
                  href="https://x.com/i/communities/2006552226756477298" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="brutalist-button px-4 py-2 text-xs sm:text-sm md:text-lg font-black uppercase italic tracking-tighter"
                >
                  join X comm.
                </a>
              </div>
              
              <div className="flex items-center gap-6 group">
                <Logo className="w-24 h-24 md:w-40 md:h-40 logo-trace-active transition-transform duration-500" />
                <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-black text-[#ffdf00] drop-shadow-[5px_5px_0px_#000] leading-[0.9] tracking-tighter uppercase text-center lg:text-left">
                  OPPOSITE COIN<br />
                  <span className="opacity-80 text-[0.7em] block mt-2">| NIOC ETISOPPO</span>
                </h1>
              </div>

              <div className="bg-white text-black font-black px-4 py-1.5 inline-block uppercase tracking-[0.2em] text-[10px] md:text-sm border-4 border-black shadow-[4px_4px_0px_#0044ff] mx-auto lg:mx-0">
                NIOC ETISOPPO | OPPOSITE COIN // LEARNING CURVE: 100%
              </div>
            </div>
            
            <div className="space-y-4 max-w-full sm:max-w-md">
              <button 
                onClick={copyCA}
                className="brutalist-button w-full py-6 text-2xl font-black uppercase tracking-tighter hover:bg-white hover:text-[#0044ff]"
              >
                {copied ? 'ADDR_SYNCED_OK' : 'FETCH_CONTRACT_ADDR'}
              </button>
            </div>
          </div>
          
          {/* Right Column: Text Inverter */}
          <div className="flex flex-col gap-6 md:gap-8 w-full animate-on-load stagger-2">
            <Window title="TEXT_REVERSE_PROTOCOL" className="mb-0">
              <div className="space-y-4">
                <p className="text-[#ffdf00] text-[10px] md:text-xs font-mono mb-1 uppercase tracking-[0.3em] font-black">Input signal for inversion:</p>
                <textarea 
                  className="w-full h-32 md:h-48 bg-black/50 text-white font-mono p-5 border-4 border-white/20 outline-none focus:border-[#ffdf00] focus:bg-black/70 transition-all resize-none uppercase text-sm md:text-xl shadow-inner placeholder:opacity-30"
                  placeholder="TYPE_HERE_TO_INVERSE..."
                  value={reverseInput}
                  onChange={(e) => setReverseInput(e.target.value)}
                />
                <button 
                  onClick={handleInversion}
                  className="brutalist-button w-full py-5 text-xl font-black uppercase"
                >
                  REVERSE_TEXT
                </button>
              </div>
            </Window>
          </div>
        </div>

        {/* Reveal Text Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10 mb-10 md:mb-16">
           <Window title="OPPOSITE MARKET POTENTIAL" className="mb-0" staggerClass="stagger-3">
              <div className="text-4xl md:text-6xl font-black italic tracking-tighter text-white truncate hover:text-[#ffdf00] transition-colors cursor-default">$100,000,000</div>
              <div className="text-[10px] md:text-xs text-[#ffdf00] uppercase mt-2 font-black tracking-[0.3em]">Mkt_Cap_Void_Reference</div>
           </Window>
           <Window title="TRADING ADVICE" className="mb-0" staggerClass="stagger-4">
              <div className="text-4xl md:text-6xl font-black italic tracking-tighter text-white">DO THE OPPOSITE</div>
              <div className="text-[10px] md:text-xs text-[#ffdf00] uppercase mt-2 font-black tracking-[0.3em]">traders behaviour: not the same</div>
           </Window>
           <div 
              ref={blackBoxRef}
              className={`animate-on-load stagger-5 border-4 border-white p-8 bg-black text-[#ffdf00] italic font-black text-xl md:text-2xl uppercase flex items-center justify-center text-center rotate-2 hover:rotate-0 transition-all duration-500 shadow-[10px_10px_0px_#fff] min-h-[160px] leading-tight cursor-default overflow-hidden ${isGlitching ? 'glitch-trigger' : ''}`}
           >
              {isRevealed 
                ? "SUCCESSFUL TRADERS DO THE OPPOSITE OF UNSUCCESSFUL TRADERS"
                : " SREDART LUFSSECCUSNU FO ETISOPPO EHT OD SREDART LUFSSECCUS "
              }
            </div>
        </div>

        {/* Mini Game Section */}
        <div className="animate-on-load stagger-5">
          <ReverseRunner />
        </div>

        {/* Live Chart */}
        <Window title="LIVE_MARKET_VISUALIZER" className="w-full animate-on-load stagger-5">
          <div className="relative w-full aspect-[4/5] sm:aspect-video md:aspect-[21/9] min-h-[500px] md:min-h-[700px] border-4 border-white/20 overflow-hidden bg-black shadow-2xl">
            <iframe 
              src="https://dexscreener.com/solana/2W1uC9APvpGGBrVSLii1aRNonyyqS38H3cz6okttpump?embed=1&theme=dark&trades=0&info=0"
              className="absolute inset-0 w-full h-full border-0 grayscale hover:grayscale-0 transition-all duration-1000"
              title="DexScreener Live Chart"
              loading="lazy"
            />
          </div>
        </Window>

        <div className="text-center mt-20 mb-10 text-[10px] font-mono tracking-[0.5em] text-white/40 uppercase italic px-4 hover:text-white transition-colors duration-500">
          {"THIS IS NOT FINANCIAL ADVICE".split('').reverse().join('')}
        </div>

        <footer className="pb-24 border-t-4 border-white pt-12 text-[10px] flex flex-col md:flex-row justify-between items-center opacity-80 uppercase tracking-[0.25em] font-black text-center gap-10 px-4 animate-on-load stagger-5">
          <p className="hover:text-[#ffdf00] transition-colors">© 2025 OPPOSITE_FOUNDATION // ALL RIGHTS REVERSED</p>
          <div className="flex flex-wrap justify-center gap-12">
            <a 
              href="https://x.com/oppositecoin_" 
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#ffdf00] transition-all duration-300 border-b-2 border-transparent hover:border-[#ffdf00] transform hover:-translate-y-1"
            >
              TWITTER
            </a>
            <a 
              href="https://dexscreener.com/solana/9psv4eelqygpzn6uvzz2catnlnweg47jjtmqrdn396aj" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="hover:text-[#ffdf00] transition-all duration-300 border-b-2 border-transparent hover:border-[#ffdf00] transform hover:-translate-y-1"
            >
              DEX_SYSTEM
            </a>
          </div>
        </footer>
      </main>

      {/* Marquee Ticker */}
      <div className="fixed bottom-0 left-0 w-full h-12 bg-[#ffdf00] text-black flex items-center overflow-hidden border-t-4 border-black z-[100] shadow-[0_-10px_20px_rgba(0,0,0,0.3)]">
        <div className="whitespace-nowrap animate-marquee font-black text-sm md:text-base uppercase tracking-widest py-2">
          can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // 
          can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // can't do the same shit over and over again and expect a different outcome, let's do the opposite this time // 
        </div>
      </div>
    </div>
  );
};

export default App;
