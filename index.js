
import { firebaseService, auth } from './firebase-config.js';

/**
 * ESTADO GLOBAL
 */
let state = {
    view: 'store',
    user: null,
    cart: [],
    products: [],
    allUsers: [],
    orders: [],
    settings: {},
    isCartOpen: false,
    isAdminModalOpen: false,
    adminTab: 'products',
    currentBase64: null // Persistencia para la imagen del modal
};

/**
 * UTILIDADES DE IMAGEN
 * Redimensionamiento a 250px y calidad baja para archivos insignificantes (5kb-10kb)
 */
async function resizeImage(base64Str, maxWidth = 250, maxHeight = 250) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.src = base64Str;
        img.onerror = () => reject(new Error("Imagen inválida."));
        img.onload = () => {
            let width = img.width;
            let height = img.height;
            if (width > height) {
                if (width > maxWidth) { height *= maxWidth / width; width = maxWidth; }
            } else {
                if (height > maxHeight) { width *= maxHeight / height; height = maxHeight; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width; canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.3)); // Calidad mínima para asegurar subida inmediata
        };
    });
}

function showNotification(message, type = 'success') {
    const container = document.getElementById('notification-container');
    if (!container) return;
    const toast = document.createElement('div');
    const colorClass = type === 'error' ? 'text-red-600 bg-red-50 border-red-100' : 'text-indigo-600 bg-indigo-50 border-indigo-100';
    toast.className = `notification-toast flex items-center p-4 bg-white rounded-2xl shadow-xl border border-slate-100 slide-in pointer-events-auto mb-2`;
    toast.innerHTML = `<div class="p-2 rounded-xl ${colorClass} font-bold text-xs uppercase">${type}</div><div class="ml-3 text-sm font-bold text-slate-700">${message}</div>`;
    container.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 400); }, 5000);
}

/**
 * FUNCIONES GLOBALES
 */
window.navigate = (v) => { state.view = v; render(); };
window.toggleCart = () => { state.isCartOpen = !state.isCartOpen; render(); };
window.toggleAdminModal = (val) => { 
    state.isAdminModalOpen = val; 
    if (!val) state.currentBase64 = null;
    render(); 
};
window.setAdminTab = (tab) => { state.adminTab = tab; render(); };
window.logout = async () => { await firebaseService.logout(); window.location.reload(); };

window.addToCart = (id) => {
    const p = state.products.find(prod => prod.id === id);
    if (!p || p.stock <= 0) return;
    const existing = state.cart.find(i => i.id === id);
    if (existing) {
        if (existing.quantity + 1 > p.stock) return showNotification('No hay más stock', 'error');
        existing.quantity++;
    } else { state.cart.push({ ...p, quantity: 1 }); }
    showNotification(`Añadido: ${p.name}`);
    render();
};

window.updateQty = (id, delta) => {
    const item = state.cart.find(i => i.id === id);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) state.cart = state.cart.filter(i => i.id !== id);
    render();
};

window.deleteProduct = async (id) => {
    if (!id) return;
    if (!confirm('¿Eliminar producto del catálogo definitivamente?')) return;
    try {
        await firebaseService.deleteProduct(id);
        showNotification('Eliminado correctamente');
        state.products = state.products.filter(p => p.id !== id);
        render();
    } catch (e) {
        showNotification('Error al eliminar', 'error');
    }
};

window.approveUser = async (uid, val) => {
    await firebaseService.updateUser(uid, { isApproved: val });
    showNotification('Usuario actualizado');
    render();
};

window.updateUserDiscount = async (uid, val) => {
    await firebaseService.updateUser(uid, { discount: parseInt(val) || 0 });
    showNotification('Descuento actualizado');
};

window.updateOrderStatus = async (oid, val) => {
    await firebaseService.updateOrderStatus(oid, val);
    showNotification('Estado actualizado');
    render();
};

window.finishOrder = async () => {
    const total = state.cart.reduce((a, b) => a + (b.price * b.quantity), 0) * (1 - (state.user?.discount || 0) / 100);
    try {
        await firebaseService.saveOrder({
            userId: state.user.id,
            username: state.user.username,
            total,
            status: 'pending',
            items: state.cart
        });
        state.cart = [];
        showNotification('Pedido informado.');
        window.navigate('my-orders');
    } catch (e) { showNotification('Error al enviar pedido', 'error'); }
};

/**
 * MOTOR DE RENDERIZADO
 */
async function render() {
    const root = document.getElementById('app-root');
    const navRoot = document.getElementById('navbar-root');
    const cartRoot = document.getElementById('cart-root');
    if (!root) return;

    if (state.user) {
        const [products, settings] = await Promise.all([
            firebaseService.getProducts(),
            firebaseService.getSettings()
        ]);
        state.products = products;
        state.settings = settings;
        if (state.user.isAdmin) {
            state.allUsers = await firebaseService.getAllUsers();
            state.orders = await firebaseService.getOrders();
        } else {
            state.orders = await firebaseService.getOrders(state.user.id);
        }
    }

    // Render Navbar
    navRoot.innerHTML = state.user ? `
        <nav class="bg-white border-b h-16 flex items-center px-4 justify-between sticky top-0 z-50">
            <div class="flex items-center gap-4">
                <span class="font-black italic text-indigo-600 cursor-pointer" onclick="window.navigate('store')">${state.settings?.name || 'STORE'}</span>
                <div class="hidden md:flex gap-4">
                    <button onclick="window.navigate('store')" class="text-xs font-bold uppercase ${state.view === 'store' ? 'text-indigo-600' : 'text-slate-400'}">Catálogo</button>
                    ${state.user.isAdmin ? `<button onclick="window.navigate('admin')" class="text-xs font-bold uppercase ${state.view === 'admin' ? 'text-indigo-600' : 'text-slate-400'}">Admin</button>` : ''}
                </div>
            </div>
            <div class="flex items-center gap-4">
                <button onclick="window.toggleCart()" class="relative p-2 text-slate-400">
                    <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-width="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"/></svg>
                    ${state.cart.length ? `<span class="absolute top-0 right-0 bg-indigo-600 text-white text-[8px] font-bold px-1 rounded-full">${state.cart.length}</span>` : ''}
                </button>
                <div class="text-right hidden sm:block">
                    <p class="text-[10px] font-black uppercase">${state.user.username}</p>
                    <p class="text-[9px] text-slate-400">DTO: ${state.user.discount}%</p>
                </div>
                <button onclick="window.logout()" class="text-slate-300 hover:text-red-500 transition-colors">
                    <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
                </button>
            </div>
        </nav>` : '';

    // Render Main View
    if (state.view === 'login') return renderLogin(root);
    if (state.view === 'register') return renderRegister(root);
    if (state.view === 'pending') { root.innerHTML = '<div class="text-center py-20 font-black italic text-2xl">ESPERANDO APROBACIÓN...</div>'; return; }
    if (state.view === 'admin') return renderAdmin(root);
    if (state.view === 'my-orders') return renderMyOrders(root);
    if (state.view === 'checkout') return renderCheckout(root);
    renderStore(root);

    // Render Cart
    cartRoot.innerHTML = state.isCartOpen ? `
        <div class="fixed inset-0 z-[100] flex justify-end">
            <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onclick="window.toggleCart()"></div>
            <div class="relative w-full max-w-sm bg-white h-full shadow-2xl flex flex-col slide-in">
                <div class="p-8 border-b flex justify-between items-center"><h2 class="text-2xl font-black italic">Carrito</h2><button onclick="window.toggleCart()">Cerrar</button></div>
                <div class="flex-1 overflow-y-auto p-4 space-y-4">
                    ${state.cart.map(item => `
                        <div class="flex gap-4 items-center bg-slate-50 p-3 rounded-2xl border">
                            <img src="${item.imageUrl}" class="w-12 h-12 rounded-xl object-cover">
                            <div class="flex-1"><h4 class="text-xs font-black line-clamp-1">${item.name}</h4><p class="text-xs font-bold">$${item.price.toLocaleString()}</p></div>
                            <div class="flex items-center gap-2"><button onclick="window.updateQty('${item.id}', -1)">-</button><span class="text-xs font-black">${item.quantity}</span><button onclick="window.updateQty('${item.id}', 1)">+</button></div>
                        </div>`).join('')}
                </div>
                <div class="p-8 border-t bg-slate-50"><button onclick="window.navigate('checkout'); window.toggleCart();" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Finalizar</button></div>
            </div>
        </div>` : '';

    renderProductModal();
}

function renderLogin(root) {
    root.innerHTML = `<div class="max-w-md mx-auto bg-white p-12 rounded-[3rem] border shadow-sm mt-12"><h2 class="text-3xl font-black mb-8 italic text-center">Ingreso</h2><form id="login-form" class="space-y-4"><input type="email" id="l-email" placeholder="Email" class="w-full p-4 bg-slate-50 rounded-2xl" required><input type="password" id="l-pass" placeholder="Clave" class="w-full p-4 bg-slate-50 rounded-2xl" required><button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Entrar</button></form><button onclick="window.navigate('register')" class="w-full mt-4 text-xs font-bold text-slate-400">¿No tienes cuenta? Regístrate</button></div>`;
    document.getElementById('login-form').onsubmit = async (e) => {
        e.preventDefault();
        try { await firebaseService.login(document.getElementById('l-email').value, document.getElementById('l-pass').value); } 
        catch (err) { showNotification('Error al entrar', 'error'); }
    };
}

function renderRegister(root) {
    root.innerHTML = `<div class="max-w-md mx-auto bg-white p-12 rounded-[3rem] border shadow-sm mt-12"><h2 class="text-3xl font-black mb-8 italic text-center">Registro</h2><form id="reg-form" class="space-y-4"><input type="text" id="r-name" placeholder="Tu Nombre" class="w-full p-4 bg-slate-50 rounded-2xl" required><input type="email" id="r-email" placeholder="Email" class="w-full p-4 bg-slate-50 rounded-2xl" required><input type="password" id="r-pass" placeholder="Clave (6+)" class="w-full p-4 bg-slate-50 rounded-2xl" required minlength="6"><button type="submit" class="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase">Registrarme</button></form><button onclick="window.navigate('login')" class="w-full mt-4 text-xs font-bold text-slate-400">Ya tengo cuenta</button></div>`;
    document.getElementById('reg-form').onsubmit = async (e) => {
        e.preventDefault();
        try { await firebaseService.registerUser(document.getElementById('r-email').value, document.getElementById('r-name').value, document.getElementById('r-pass').value); showNotification('Solicitud enviada.'); window.navigate('login'); } 
        catch (err) { showNotification('Error al registrar', 'error'); }
    };
}

function renderStore(root) {
    const discount = state.user?.discount || 0;
    root.innerHTML = `
        <div class="mb-8"><h1 class="text-4xl font-black italic">Catálogo</h1><p class="text-slate-400 font-bold">Bienvenido, disfruta tu beneficio del ${discount}%.</p></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            ${state.products.map(p => `
                <div class="bg-white rounded-[2.5rem] overflow-hidden border shadow-sm hover:shadow-xl transition-all">
                    <img src="${p.imageUrl}" class="w-full aspect-square object-cover">
                    <div class="p-6 text-center">
                        <h3 class="font-black text-lg">${p.name}</h3>
                        <p class="text-2xl font-black text-indigo-600 italic mt-2">$${(p.price * (1-discount/100)).toLocaleString()}</p>
                        ${discount > 0 ? `<p class="text-[10px] text-slate-300 line-through">$${p.price.toLocaleString()}</p>` : ''}
                        <button onclick="window.addToCart('${p.id}')" class="w-full mt-4 bg-indigo-600 text-white py-3 rounded-2xl font-black uppercase text-xs">Agregar</button>
                    </div>
                </div>`).join('')}
        </div>`;
}

function renderAdmin(root) {
    root.innerHTML = `
        <div class="flex justify-between items-center mb-8"><h1 class="text-3xl font-black italic">Panel Admin</h1><div class="flex bg-white p-1 rounded-2xl border shadow-sm"><button onclick="window.setAdminTab('products')" class="px-6 py-2 text-[10px] font-black uppercase rounded-xl ${state.adminTab === 'products' ? 'bg-indigo-600 text-white' : ''}">Productos</button><button onclick="window.setAdminTab('users')" class="px-6 py-2 text-[10px] font-black uppercase rounded-xl ${state.adminTab === 'users' ? 'bg-indigo-600 text-white' : ''}">Usuarios</button></div></div>
        ${state.adminTab === 'products' ? `
            <div class="bg-white rounded-[2rem] border overflow-hidden shadow-sm">
                <div class="p-6 border-b flex justify-between items-center"><h3 class="font-black">Inventario</h3><button onclick="window.toggleAdminModal(true)" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase">+ Nuevo</button></div>
                <div class="overflow-x-auto"><table class="w-full text-left">
                    <thead class="bg-slate-50 text-[10px] font-black uppercase text-slate-400"><tr><th class="p-4">Foto</th><th class="p-4">Nombre</th><th class="p-4">Precio</th><th class="p-4">Stock</th><th class="p-4">Acción</th></tr></thead>
                    <tbody class="divide-y">${state.products.map(p => `<tr><td class="p-4"><img src="${p.imageUrl}" class="w-10 h-10 rounded-lg object-cover"></td><td class="p-4 font-bold text-sm">${p.name}</td><td class="p-4 font-black">$${p.price}</td><td class="p-4 font-bold text-indigo-600">${p.stock}</td><td class="p-4"><button onclick="window.deleteProduct('${p.id}')" class="text-red-500 font-black text-[10px] uppercase">Eliminar</button></td></tr>`).join('')}</tbody>
                </table></div>
            </div>` : `
            <div class="bg-white rounded-[2rem] border overflow-hidden shadow-sm">
                <table class="w-full text-left"><thead class="bg-slate-50 text-[10px] font-black uppercase text-slate-400"><tr><th class="p-4">Usuario</th><th class="p-4">DTO (%)</th><th class="p-4">Acción</th></tr></thead>
                <tbody class="divide-y">${state.allUsers.map(u => `<tr><td class="p-4"><p class="font-black text-sm">${u.username}</p><p class="text-[9px] text-slate-400">${u.email}</p></td><td class="p-4"><input type="number" value="${u.discount}" onchange="window.updateUserDiscount('${u.id}', this.value)" class="w-12 bg-slate-50 p-1 text-center font-black rounded-lg"></td><td class="p-4"><button onclick="window.approveUser('${u.id}', ${!u.isApproved})" class="text-[10px] font-black uppercase ${u.isApproved ? 'text-red-500' : 'text-green-600'}">${u.isApproved ? 'Baja' : 'Aprobar'}</button></td></tr>`).join('')}</tbody></table>
            </div>`}
    `;
}

function renderProductModal() {
    const existing = document.getElementById('admin-product-modal');
    if (existing) existing.remove();
    if (!state.isAdminModalOpen) return;

    const modal = document.createElement('div');
    modal.id = 'admin-product-modal';
    modal.className = "fixed inset-0 z-[110] flex items-center justify-center p-4";
    modal.innerHTML = `
        <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-md" onclick="window.toggleAdminModal(false)"></div>
        <div class="relative bg-white w-full max-w-lg rounded-[3rem] p-10 shadow-2xl slide-in">
            <h2 class="text-3xl font-black mb-6 italic">Nuevo Producto</h2>
            <form id="product-form" class="space-y-4">
                <input type="text" id="p-name" placeholder="Nombre" class="w-full p-4 bg-slate-50 rounded-2xl font-bold" required>
                <div class="grid grid-cols-2 gap-4">
                    <input type="number" id="p-price" placeholder="Precio ($)" class="w-full p-4 bg-slate-50 rounded-2xl font-bold" required>
                    <input type="number" id="p-stock" placeholder="Stock" class="w-full p-4 bg-slate-50 rounded-2xl font-bold" required>
                </div>
                <div class="relative h-24 bg-indigo-50/50 border-2 border-dashed border-indigo-100 rounded-[2rem] flex flex-col items-center justify-center text-center">
                    <input type="file" id="p-image" class="absolute inset-0 opacity-0 cursor-pointer" accept="image/*">
                    <span class="text-[10px] font-black text-indigo-400 uppercase tracking-widest px-4" id="img-label">${state.currentBase64 ? 'Imagen lista ✓' : 'Subir Foto'}</span>
                </div>
                <div class="pt-4 flex gap-4">
                    <button type="button" onclick="window.toggleAdminModal(false)" class="flex-1 p-4 bg-slate-100 rounded-2xl font-black uppercase text-xs">Cerrar</button>
                    <button type="submit" id="btn-save" class="flex-[2] bg-indigo-600 text-white rounded-2xl font-black uppercase text-xs">Guardar Producto</button>
                </div>
            </form>
        </div>`;
    document.body.appendChild(modal);

    const imgInput = document.getElementById('p-image');
    imgInput.onchange = (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = () => { 
                state.currentBase64 = reader.result; 
                document.getElementById('img-label').innerText = "Imagen Procesada ✓";
            };
            reader.readAsDataURL(file);
        }
    };

    document.getElementById('product-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-save');
        btn.disabled = true; btn.innerText = 'Subiendo...';
        try {
            let processedImg = state.currentBase64;
            if (state.currentBase64) processedImg = await resizeImage(state.currentBase64);
            await firebaseService.saveProduct({
                name: document.getElementById('p-name').value,
                price: document.getElementById('p-price').value,
                stock: document.getElementById('p-stock').value,
                imageUrl: processedImg
            });
            showNotification('Guardado con éxito');
            window.toggleAdminModal(false);
            render();
        } catch (err) {
            showNotification(err.message, 'error');
            btn.disabled = false; btn.innerText = 'Guardar Producto';
        }
    };
}

function renderCheckout(root) {
    const total = state.cart.reduce((a, b) => a + (b.price * b.quantity), 0) * (1 - (state.user?.discount || 0) / 100);
    root.innerHTML = `<div class="max-w-2xl mx-auto py-12 text-center"><h1 class="text-4xl font-black mb-8 italic">Pagar</h1><div class="bg-indigo-600 text-white p-10 rounded-[3rem] shadow-xl mb-8"><p class="text-[10px] font-black uppercase opacity-60">Alias de Pago:</p><p class="text-2xl font-mono font-black py-4 select-all">${state.settings?.transferAlias || 'SIN ALIAS'}</p><p class="text-3xl font-black italic mt-4">Total: $${total.toLocaleString()}</p></div><button onclick="window.finishOrder()" class="w-full bg-indigo-600 text-white py-6 rounded-[2.5rem] font-black uppercase shadow-2xl">Confirmar Pago de Seña</button></div>`;
}

function renderMyOrders(root) {
    root.innerHTML = `<div class="mb-8"><h1 class="text-3xl font-black italic">Mis Compras</h1></div><div class="grid gap-4">${state.orders.map(o => `<div class="bg-white p-6 rounded-3xl border flex justify-between items-center shadow-sm"><div><p class="text-xs font-black uppercase text-slate-300">#${o.id.substring(0,6)}</p><p class="text-2xl font-black italic">$${o.total.toLocaleString()}</p></div><div class="px-4 py-2 bg-slate-50 rounded-xl text-[10px] font-black uppercase">${o.status}</div></div>`).join('')}</div>`;
}

// Escucha de Auth y primer render
auth.onAuthStateChanged(async (user) => {
    if (user) {
        let userData = await firebaseService.getUserData(user.uid);
        if (user.email === 'aldofabriciocruz@gmail.com') {
            if (!userData) { userData = { id: user.uid, email: user.email, username: 'Admin', isAdmin: true, isApproved: true, discount: 0 }; await firebaseService.updateUser(user.uid, userData); }
            state.user = { ...userData, isAdmin: true };
            window.navigate('admin');
        } else if (userData) {
            state.user = userData;
            window.navigate(userData.isApproved ? 'store' : 'pending');
        } else { window.navigate('login'); }
    } else { window.navigate('login'); }
});
