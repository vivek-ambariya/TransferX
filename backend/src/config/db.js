import mongoose from 'mongoose';
import { env } from './env.js';

// Connect to MongoDB using the configured URI
export async function connectDB() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongodbUri);
  console.log(`MongoDB connected: ${mongoose.connection.host}`);
}

// Close the active MongoDB connection
export async function disconnectDB() {
  await mongoose.disconnect();
}
