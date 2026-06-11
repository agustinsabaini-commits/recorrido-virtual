import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: "AIzaSyDpzPgHqNF1-STxXByGTWqwTSoTZ3FaubM",
  authDomain: "tour-inmobiliario.firebaseapp.com",
  projectId: "tour-inmobiliario",
  storageBucket: "tour-inmobiliario.firebasestorage.app",
  messagingSenderId: "40528039163",
  appId: "1:40528039163:web:f5b1b8e118fe244edcb45e"
}

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app)
export const storage = getStorage(app)
export default app
