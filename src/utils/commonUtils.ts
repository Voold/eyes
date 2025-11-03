export const startWebcam = async (videoRef) => {
    try {
      // Запрашиваем максимальное доступное разрешение
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { max: 4096 },  // 4K максимум
          height: { max: 2160 },  // 2K максимум
          frameRate: { max: 60 }
        }
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play();
        };
      }
    } catch (err) {
      console.error('Ошибка камеры:', err);
    }
  };