// Face helpers. The face-api library and its models are loaded only when
// someone actually opens a face scan, so the rest of the app stays light.
const MODEL_URL = import.meta.env.VITE_FACE_MODEL_URL || '/models';

let loading = null;

export function loadFaceApi() {
  if (!loading) {
    loading = import('@vladmandic/face-api')
      .then(async (mod) => {
        const faceapi = mod.nets ? mod : mod.default;
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);
        return faceapi;
      })
      .catch((err) => {
        loading = null; // allow a retry
        throw new Error(
          `Could not load the face models from ${MODEL_URL}. Check that frontend/public/models has the model files.`
        );
      });
  }
  return loading;
}

// Returns the 128 numbers for the one face in the video, or throws a clear message.
export async function readFace(video) {
  const faceapi = await loadFaceApi();
  const found = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
  if (found.length === 0) throw new Error('No face found. Look at the camera in good light.');
  if (found.length > 1) throw new Error('More than one face found. Only you should be in the picture.');
  return Array.from(found[0].descriptor);
}
