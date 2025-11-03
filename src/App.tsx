import { useRef, useState, useEffect, useCallback } from 'react';
import './App.css';
// Импортируем EyePosition и EyeTracker, а также новый тип PredictFunction
import { EyeTracker, EyePosition, PredictFunction } from './utils/eye_tracker.ts';
import { introduce } from './utils/introduce.ts';
// Изменяем импорт, чтобы соответствовать экспорту из clickOrNothing.ts
import { initTmModel } from "./utils/clickOrNothing.ts";

function App() {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const trackerRef = useRef<EyeTracker | null>(null); // Храним трекер
    
    // Храним функцию предсказания TM в Ref, чтобы избежать перезапуска useEffect
    // Инициализируем заглушкой, соответствующей типу PredictFunction
    const tmPredictFnRef = useRef<PredictFunction>(async () => 0 as 0 | 1); 

    // Состояние для отображения позиции глаза
    const [eyePosition, setEyePosition] = useState<EyePosition>({
      leftPupil: null,
      rightPupil: null,
      confidence: 0,
      status: 0, // ВАЖНО: Инициализируем статус
    });
    
    const [isTracking, setIsTracking] = useState(false);
    
    // 1. СОСТОЯНИЕ: для рендеринга и для обновления настроек через UI
    const [setting, setSetting] = useState([0.59, 0.52, 0.49, 0.6]);
    
    // 2. REF: для стабильного доступа к актуальному setting из drawPupils
    // Используется для предотвращения перезапуска основного useEffect
    const settingRef = useRef(setting);

    // 3. ЭФФЕКТ: Синхронизируем Ref с State при каждом изменении setting
    useEffect(() => {
      settingRef.current = setting;
    }, [setting]);


    // Рисование на канвасе — теперь БЕЗ ЗАВИСИМОСТИ от setting, читаем из Ref
    const drawPupils = useCallback((position: EyePosition) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      // Синхронизируем размеры
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // --- Читаем актуальное значение setting из Ref ---
      const currentSetting = settingRef.current; 

      // Левый зрачок (красный)
      if (position.leftPupil) {
        ctx.beginPath();
        ctx.arc(
          position.leftPupil.x * canvas.width,
          position.leftPupil.y * canvas.height,
          5, // Увеличим размер для лучшей видимости
          0,
          2 * Math.PI
        );
        ctx.fillStyle = position.status === 1 ? 'yellow' : 'red'; // Цвет зависит от статуса клика
        ctx.fill();
      }

      // Правый зрачок (синий)
      if (position.rightPupil) {
        ctx.beginPath();
        ctx.arc(
          position.rightPupil.x * canvas.width,
          position.rightPupil.y * canvas.height,
          5, // Увеличим размер для лучшей видимости
          0,
          2 * Math.PI
        );
        ctx.fillStyle = position.status === 1 ? 'yellow' : 'blue'; // Цвет зависит от статуса клика
        ctx.fill();
      }
      
      // Центральная точка (жёлтая), использующая настройки
      if (position.leftPupil && position.rightPupil) {
        const centerX = (position.leftPupil.x + position.rightPupil.x) / 2;
        const centerY = (position.leftPupil.y + position.rightPupil.y) / 2;

        ctx.beginPath();
        ctx.arc(
          // --- Используем значение из Ref (currentSetting) ---
          ...introduce(
            ...currentSetting,
            centerX,
            centerY,
            canvas.height,
            canvas.width
          ),
          15,
          0,
          2 * Math.PI
        );
        // Изменим цвет в зависимости от статуса клика
        ctx.fillStyle = position.status === 1 ? 'lime' : 'yellow'; 
        ctx.fill();
      }
    // Функция теперь стабильна, так как зависит только от стабильных Ref-ов
    }, [videoRef, canvasRef]); // Убрали setting из зависимостей


    // Инициализация трекера и модели TM — запускается один раз
    // drawPupils теперь стабилен, поэтому главный useEffect не перезапускается
    useEffect(() => {
      let retryTimeout: number | null = null;
      let stream: MediaStream | null = null;

      const startTracker = async () => {
        if (isTracking || !videoRef.current) return;

        try {
          setIsTracking(true);

          // 1. Инициализируем модель TM
          tmPredictFnRef.current = await initTmModel();

          // 2. Создаём трекер
          const tracker = new EyeTracker();
          trackerRef.current = tracker;

          // 3. Подписываемся на обновления
          // Используется стабильная версия drawPupils
          tracker.onUpdate = (position) => {
            setEyePosition(position);
            // Сохраняем последнюю позицию
            (tracker.onUpdate as any).lastPosition = { 
              leftPupil: position.leftPupil, 
              rightPupil: position.rightPupil, 
              confidence: position.confidence 
            };
            drawPupils(position); // <- Вызывает стабильную функцию
          };

          // 4. Получаем поток с камеры
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
          videoRef.current.srcObject = stream;
          
          await new Promise(resolve => {
            videoRef.current!.onloadedmetadata = () => resolve(true);
          });

          // 5. Запускаем отслеживание
          await tracker.start(videoRef.current, tmPredictFnRef.current);
          console.log('Отслеживание и TM запущены');
        } catch (err) {
          console.error('Ошибка при запуске трекера или камеры:', err);
          setIsTracking(false);
          retryTimeout = window.setTimeout(startTracker, 3000);
        }
      };

      const stopTracker = () => {
        const tracker = trackerRef.current;
        if (tracker) {
          tracker.stop();
          trackerRef.current = null;
        }
        if (retryTimeout) {
          window.clearTimeout(retryTimeout);
          retryTimeout = null;
        }
        if (videoRef.current && videoRef.current.srcObject) {
          (videoRef.current.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
          videoRef.current.srcObject = null;
        } else if (stream) {
          stream.getTracks().forEach((track) => track.stop());
        }
        setIsTracking(false);
      };

      startTracker();

      return () => {
        stopTracker();
      };
      // Зависимость [drawPupils] нужна, чтобы линтер был доволен, 
      // но поскольку drawPupils теперь стабилен, эффект запускается только один раз.
    }, [drawPupils]);


    return (
      <div className="container">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="video"
        />
        <canvas
          ref={canvasRef}
          className="canvas"
        />
        <div className="overlay"></div>

        <div
          className="setting bl"
          title="Калибровка: Нижний Левый угол"
          onClick={() => {
            if (eyePosition.leftPupil && eyePosition.rightPupil) {
              // Обновляем setting[0] (X_min) и setting[3] (Y_max)
              setSetting([
                (eyePosition.rightPupil.x + eyePosition.leftPupil.x) / 2, // Новый X_min
                setting[1],
                setting[2],
                (eyePosition.rightPupil.y + eyePosition.leftPupil.y) / 2 // Новый Y_max
              ]);
            }
          }}
        >
          BL (Калибровка)
        </div>

        <div
          className="setting tr"
          title="Калибровка: Верхний Правый угол"
          onClick={() => {
            if (eyePosition.leftPupil && eyePosition.rightPupil) {
              // Обновляем setting[1] (Y_min) и setting[2] (X_max)
              setSetting([
                setting[0],
                (eyePosition.rightPupil.y + eyePosition.leftPupil.y) / 2, // Новый Y_min
                (eyePosition.rightPupil.x + eyePosition.leftPupil.x) / 2, // Новый X_max
                setting[3]
              ]);
            }
          }}
        >
          TR (Калибровка)
        </div>

        <div className="info">
          <h3>Статус отслеживания</h3>
          <p>
            <strong>Статус:</strong>{' '}
            <span style={{ color: eyePosition.status === 1 ? 'lime' : 'red', fontWeight: 'bold' }}>
              {eyePosition.status === 1 ? 'КЛИК (1) 🟢' : 'НЕ КЛИК (0) 🔴'}
            </span>
          </p>
          <p>
            <strong>Доверие TM:</strong>{' '}
            {eyePosition.confidence.toFixed(2)}
          </p>
          <hr/>
          <h3>Позиции зрачков</h3>
          <p>
            <strong>Левый зрачок:</strong>{' '}
            {eyePosition.leftPupil
              ? `X: ${eyePosition.leftPupil.x.toFixed(3)}, Y: ${eyePosition.leftPupil.y.toFixed(3)}`
              : 'Не обнаружен'}
          </p>
          <p>
            <strong>Правый зрачок:</strong>{' '}
            {eyePosition.rightPupil
              ? `X: ${eyePosition.rightPupil.x.toFixed(3)}, Y: ${eyePosition.rightPupil.y.toFixed(3)}`
              : 'Не обнаружен'}
          </p>
          <p>
            <strong>Центр:</strong>{' '}
            {eyePosition.leftPupil && eyePosition.rightPupil
              ? `X: ${((eyePosition.leftPupil.x + eyePosition.rightPupil.x) / 2).toFixed(3)}, ` +
                `Y: ${((eyePosition.leftPupil.y + eyePosition.rightPupil.y) / 2).toFixed(3)}`
              : 'Не обнаружен'}
          </p>
          <hr/>
          <h3>Текущие настройки</h3>
          <p>
            **Setting:** <span className="setting-value">X_min: {setting[0].toFixed(3)}</span> | 
            <span className="setting-value">Y_min: {setting[1].toFixed(3)}</span> | 
            <span className="setting-value">X_max: {setting[2].toFixed(3)}</span> | 
            <span className="setting-value">Y_max: {setting[3].toFixed(3)}</span>
          </p>
        </div>
      </div>
    );
}

export default App;