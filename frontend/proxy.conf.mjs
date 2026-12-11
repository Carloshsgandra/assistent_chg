// Encaminha /api para o backend. Porta alternativa: BACKEND_URL=http://localhost:8081 npm start
export default {
  '/api': {
    target: process.env.BACKEND_URL ?? 'http://localhost:8080',
    secure: false,
    changeOrigin: false,
  },
};
