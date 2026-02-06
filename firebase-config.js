
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, getDoc, collection, addDoc, getDocs, updateDoc, deleteDoc, query, where, orderBy, serverTimestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyAv-03zWh1visGu1DLtdYmDkDXUy_mz5mo",
  authDomain: "sistema-gestion3d.firebaseapp.com",
  projectId: "sistema-gestion3d",
  storageBucket: "sistema-gestion3d.firebasestorage.app",
  messagingSenderId: "427467882461",
  appId: "1:427467882461:web:7fae85795933fd09a54034"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const fdb = getFirestore(app);
export const storage = getStorage(app);

// Helper para convertir base64 a Blob (necesario para uploadBytes)
async function base64ToBlob(base64) {
    const response = await fetch(base64);
    return await response.blob();
}

export const firebaseService = {
    login: async (email, password) => {
        return await signInWithEmailAndPassword(auth, email, password);
    },
    logout: async () => {
        return await signOut(auth);
    },
    getProducts: async () => {
        try {
            const q = query(collection(fdb, "products"), orderBy("createdAt", "desc"));
            const snap = await getDocs(q);
            return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (e) {
            console.error("Error productos:", e);
            return [];
        }
    },
    saveProduct: async (product) => {
        let finalImageUrl = 'https://picsum.photos/seed/' + Math.random() + '/400/400';
        
        if (product.imageUrl && product.imageUrl.startsWith('data:image')) {
            try {
                const timestamp = Date.now();
                const filename = `products/item_${timestamp}.jpg`;
                const storageRef = ref(storage, filename);
                const blob = await base64ToBlob(product.imageUrl);
                
                // Subida directa sin timeout manual para permitir que Firebase maneje reintentos
                const uploadResult = await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
                finalImageUrl = await getDownloadURL(uploadResult.ref);
            } catch (imgError) {
                console.error("Error crítico Storage:", imgError);
                // Si falla, lanzamos el error para que la UI lo atrape
                throw new Error("Fallo de red al subir imagen. Revisa tu conexión.");
            }
        }

        const docData = {
            name: product.name || "Sin nombre",
            price: Number(product.price) || 0,
            stock: Number(product.stock) || 0,
            description: product.description || "",
            imageUrl: finalImageUrl,
            createdAt: Date.now()
        };
        const docRef = await addDoc(collection(fdb, "products"), docData);
        return docRef.id;
    },
    deleteProduct: async (id) => {
        if (!id) throw new Error("ID de producto requerido");
        const productRef = doc(fdb, "products", id);
        return await deleteDoc(productRef);
    },
    registerUser: async (email, username, password) => {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const userData = {
            id: cred.user.uid,
            email,
            username,
            discount: 0,
            isApproved: false,
            isAdmin: false
        };
        await setDoc(doc(fdb, "users", cred.user.uid), userData);
        return userData;
    },
    getUserData: async (uid) => {
        try {
            const snap = await getDoc(doc(fdb, "users", uid));
            return snap.exists() ? snap.data() : null;
        } catch (e) { return null; }
    },
    getAllUsers: async () => {
        try {
            const snap = await getDocs(collection(fdb, "users"));
            return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (e) { return []; }
    },
    updateUser: async (uid, updates) => {
        return await setDoc(doc(fdb, "users", uid), updates, { merge: true });
    },
    saveOrder: async (order) => {
        return await addDoc(collection(fdb, "orders"), { ...order, createdAt: Date.now() });
    },
    getOrders: async (userId = null) => {
        try {
            const col = collection(fdb, "orders");
            let q = userId ? query(col, where("userId", "==", userId), orderBy("createdAt", "desc")) : query(col, orderBy("createdAt", "desc"));
            const snap = await getDocs(q);
            return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (e) { return []; }
    },
    updateOrderStatus: async (oid, status) => {
        return await updateDoc(doc(fdb, "orders", oid), { status });
    },
    getSettings: async () => {
        try {
            const snap = await getDoc(doc(fdb, "settings", "global"));
            return snap.exists() ? snap.data() : { name: 'E-Commerce', transferAlias: 'PAGO.ADMIN', terms: '50% de seña.' };
        } catch (e) { return { name: 'Store' }; }
    },
    saveSettings: async (settings) => {
        return await setDoc(doc(fdb, "settings", "global"), settings);
    }
};
