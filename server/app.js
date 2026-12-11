import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import groupRoutes from './routes/groups.js';

const app = express();
app.use(cors(), express.json());

app.get('/', (req, res) => res.send('SplitEase API chal raha hai'));
app.use('/auth', authRoutes);
app.use('/groups', groupRoutes);

export default app;