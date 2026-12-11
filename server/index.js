import app from './app.js';

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server chal raha hai: http://localhost:${PORT}`));