import { FaceMesh } from '@mediapipe/face_mesh';
import { Camera } from '@mediapipe/camera_utils';

// Обновленный интерфейс для включения статуса клика
export interface EyePosition {
  leftPupil: { x: number; y: number } | null;
  rightPupil: { x: number; y: number } | null;
  confidence: number;
  // НОВОЕ: Статус, полученный от Teachable Machine
  status: 0 | 1; 
}

// Определяем тип функции предсказания, которую мы передадим
export type PredictFunction = (frame: HTMLVideoElement | HTMLCanvasElement) => Promise<0 | 1>;

export class EyeTracker {
  private faceMesh: FaceMesh;
  private isRunning = false;
  private animationFrameId: number | null = null;
  private camera: Camera | null = null;
  
  // Добавляем хранилище для функции предсказания TM
  private tmPredict: PredictFunction | null = null;

  constructor() {
    this.faceMesh = new FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    });

    this.faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.2,
      minTrackingConfidence: 0.3
    });

    this.faceMesh.onResults(this.onResults);
  }

  private onResults = (results: any) => {
    if (!this.isRunning) return;

    let position: EyePosition = {
      leftPupil: null,
      rightPupil: null,
      confidence: 0,
      status: 0, // Инициализируем статус по умолчанию
    };

    if (results.multiFaceLandmarks?.length > 0) {
      const landmarks = results.multiFaceLandmarks[0];
      // 1. Извлекаем позиции зрачков
      position = this.extractPupilPositions(landmarks);
      position.confidence = results.multiFaceLandmarksConfidence?.[0] ?? 0;
      position.status = 0; // Временно сбрасываем статус, он будет обновлен ниже
    }
    
    // 2. Вызываем функцию обновления с текущими данными (пока без статуса TM)
    if (this.onUpdate) {
      this.onUpdate(position);
    }
  };

  // Метод для обновления только статуса клика (вызывается извне)
  public updateStatus(status: 0 | 1) {
    if (this.onUpdate) {
        // Мы вызываем onUpdate, используя текущие позиции, но с новым статусом
        const currentPosition = (this.onUpdate as any).lastPosition || { leftPupil: null, rightPupil: null, confidence: 0 };
        this.onUpdate({ ...currentPosition, status: status });
    }
  }


  // onUpdate теперь должен принимать полную структуру EyePosition
  onUpdate: ((position: EyePosition) => void) | null = null;

  private extractPupilPositions(landmarks: any[]): EyePosition {
    // Внимание: МедиаПайп не предоставляет зрачки напрямую. Мы используем центроиды
    // основных точек глаза для аппроксимации. 466 и 471 - это центры зрачков
    // при включенном refineLandmarks, но для надежности берем центроид.
    const LEFT_EYE_INDICES = [263, 249, 362, 356, 466, 388, 374, 385];
    const RIGHT_EYE_INDICES = [33, 7, 163, 144, 237, 159, 145, 153];

    const leftEye = LEFT_EYE_INDICES.map(i => landmarks[i]);
    const rightEye = RIGHT_EYE_INDICES.map(i => landmarks[i]);

    return {
      leftPupil: this.findPupilCenter(leftEye),
      rightPupil: this.findPupilCenter(rightEye),
      confidence: 1, // будет перезаписано в onResults
      status: 0, 
    };
  }

  private findPupilCenter(eyePoints: any[]): { x: number; y: number } | null {
    if (eyePoints.length === 0) return null;

    const sumX = eyePoints.reduce((sum, p) => sum + p.x, 0);
    const sumY = eyePoints.reduce((sum, p) => sum + p.y, 0);

    return {
      x: sumX / eyePoints.length,
      y: sumY / eyePoints.length
    };
  }

  // Запускаем непрерывное отслеживание и передаем функцию TM predict
  async start(videoElement: HTMLVideoElement, tmPredictFn: PredictFunction) {
    this.isRunning = true;
    this.tmPredict = tmPredictFn; // Сохраняем функцию предсказания TM

    // Использование Camera для правильного воспроизведения кадров
    this.camera = new Camera(videoElement, {
        onFrame: async () => {
            // Отправляем кадр в FaceMesh для обработки
            await this.faceMesh.send({ image: videoElement });
            
            // 💡 НОВОЕ: Отдельно запускаем предсказание TM на том же кадре
            if (this.tmPredict && videoElement.videoWidth > 0) {
                const status = await this.tmPredict(videoElement);
                this.updateStatus(status);
            }
        },
        width: 640,
        height: 480
    });
    
    this.camera.start();
    console.log("MediaPipe и TM запущены.");
  }
  
  // Упрощаем stop, чтобы остановить только Camera
  stop() {
    this.isRunning = false;
    if (this.camera) {
        this.camera.stop();
        this.camera = null;
    }
  }
}
