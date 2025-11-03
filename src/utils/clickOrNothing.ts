import * as tf from '@tensorflow/tfjs';
import * as tmImage from '@teachablemachine/image';

// Путь к вашей модели (заметьте: path изменен для соответствия вашей структуре)
const path = "./ClickOrNothing/"; // Убедитесь, что это правильный путь
const MODEL_PATH = path; 

let model: tmImage.CustomMobileNet | null = null;
let maxPredictions = 0;

/**
 * Инициализирует модель Teachable Machine.
 * @returns Функция predict, готовую к приему кадра.
 */
export const initTmModel = async () => {
  if (model) return predict; // Если уже инициализирована

  const modelPath = MODEL_PATH + 'model.json';
  const metadataPath = MODEL_PATH + 'metadata.json';

  try {
    model = await tmImage.load(modelPath, metadataPath);
    maxPredictions = model.getTotalClasses();
    console.log(`TM Model loaded. Max predictions: ${maxPredictions}`);
  } catch (error) {
    console.error("Error loading TM model:", error);
    // В случае ошибки возвращаем функцию-заглушку
    return async () => 0 as 0 | 1;
  }

  return predict;
}


/**
 * Выполняет предсказание "click" (1) или "nothing" (0).
 * @param frame Видео- или canvas-элемент для анализа.
 * @returns 1, если click; 0, если nothing.
 */
const predict = async (frame: HTMLVideoElement | HTMLCanvasElement): Promise<0 | 1> => {
  if (!model) return 0 as 0 | 1;

  try {
    const predictions = await model.predict(frame);

    // Ищем классы "click" и "nothing"
    const clickPrediction = predictions.find(p => p.className.toLowerCase() === 'click');
    const nothingPrediction = predictions.find(p => p.className.toLowerCase() === 'nothing');

    if (clickPrediction && clickPrediction.probability > 0.8) {
        // Условие для клика (можно настроить порог 0.8)
        return 1;
    }

    // По умолчанию возвращаем 0 (nothing) или если уверенность низкая
    return 0;

  } catch (error) {
    // console.error("TM Prediction error:", error);
    return 0;
  }
}
