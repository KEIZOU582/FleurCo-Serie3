import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { clearCredentials, setCredentials, setUser, isAuthenticated, whoIsAuthenticated, store } from './store';

const API = `${window.location.protocol}//${window.location.hostname}:5000`;
const money = (v) => `${Number(v || 0).toLocaleString('fr-FR')} DA`;
const imageUrl = (src) => !src ? 'https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=1000&q=85' : src.startsWith('/uploads/') ? `${API}${src}` : src;
const tokenNow = () => store.getState().auth.token;

// Les fonctions fetchData/postData ajoutent Authorization uniquement si un JWT existe.
export async function fetchData(url, options = {}) {
  const token = tokenNow();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${url}`, { credentials: 'include', ...options, headers });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new Error(data?.message || data || 'Une erreur est survenue.');
  return data;
}
export async function postData(url, body, options = {}) {
  const isForm = body instanceof FormData;
  return fetchData(url, { method: 'POST', body: isForm ? body : JSON.stringify(body), headers: { ...(!isForm ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) } });
}

function PurchaseHistory({ purchases, money, imageUrl }) {
  if (!purchases.length) return <p>Vous n'avez pas encore effectué d'achat.</p>;
  return <div className="purchase-history-list">{purchases.map((purchase) => <article className="purchase-history-item" key={purchase.id}><div className="purchase-history-heading"><strong>Achat n°{purchase.id}</strong><span>{new Date(purchase.transactionDate).toLocaleString('fr-FR')}</span></div><div className="purchase-history-bouquets">{purchase.bouquets.map((bouquet) => <div className="purchase-history-bouquet" key={bouquet.id}><img src={imageUrl(bouquet.image)} alt={bouquet.name} /><div><strong>{bouquet.name}</strong><span>{bouquet.quantity} × {money(bouquet.unitPrice)}</span></div><b>{money(bouquet.subtotal)}</b></div>)}</div><div className="purchase-history-total"><span>Total de l'achat</span><strong>{money(purchase.total)}</strong></div></article>)}</div>;
}

function BrandMark() { return <span className="brand-mark">f<span>✿</span></span>; }

export default function App() {
  const dispatch = useDispatch();
  const { user } = useSelector((s) => s.auth);
  const [bouquets, setBouquets] = useState([]);
  const [flowers, setFlowers] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ login: '', password: '', fullName: '' });
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draftId, setDraftId] = useState(null);
  const [composer, setComposer] = useState({ name: '', description: '', price: '', imageUrl: '', flowers: [{ flowerId: '', quantity: 1 }] });
  const [imageFile, setImageFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState({});
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [likesModal, setLikesModal] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [purchasesOpen, setPurchasesOpen] = useState(false);
  const [purchaseHistory, setPurchaseHistory] = useState([]);

  const refreshBouquets = useCallback(async () => setBouquets(await fetchData('/api/bouquets')), []);
  const refreshDrafts = useCallback(async () => { setDrafts(user ? await fetchData('/api/drafts') : []); }, [user]);
  const refreshFlowers = useCallback(async () => setFlowers(await fetchData('/api/flowers')), []);

  useEffect(() => {
    (async () => {
      try {
        // Le navigateur envoie automatiquement le cookie httpOnly après F5.
        const auth = await fetchData('/api/user/me');
        if (auth.user) dispatch(setUser(auth.user));
        else dispatch(clearCredentials());
        await Promise.all([refreshBouquets(), refreshFlowers()]);
      } catch (e) { setNotice({ type: 'error', text: e.message }); }
      finally { setLoading(false); }
    })();
  }, [dispatch, refreshBouquets, refreshFlowers]);
  useEffect(() => { refreshBouquets().catch((e) => setNotice({ type: 'error', text: e.message })); }, [user, refreshBouquets]);
  useEffect(() => { refreshDrafts().catch((e) => setNotice({ type: 'error', text: e.message })); }, [refreshDrafts]);

  const canManage = user?.role === 'employé';
  const likedCount = useMemo(() => bouquets.filter((b) => b.liked).length, [bouquets]);
  const cartLines = useMemo(() => Object.entries(selected).map(([id, quantity]) => ({ bouquet: bouquets.find((b) => b.id === Number(id)), quantity: Number(quantity) })).filter((line) => line.bouquet && line.quantity > 0), [selected, bouquets]);
  const cartTotal = cartLines.reduce((sum, line) => sum + Number(line.bouquet.price || 0) * line.quantity, 0);

  const submitAuth = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const result = await postData((authMode === 'login' ? '/api/user' : '/api/auth/register'), authForm);
      dispatch(setCredentials({ user: result.user }));
      setAuthOpen(false); setAuthForm({ login: '', password: '', fullName: '' });
      setNotice({ type: 'success', text: `Bienvenue ${result.user.fullName} !` });
      await refreshBouquets();
    } catch (e) { setAuthOpen(false); setNotice({ type: 'error', text: e.message }); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    try { await postData('/api/auth/logout', {}); dispatch(clearCredentials()); setDrafts([]); setSelected({}); setAccountMenuOpen(false); setComposerOpen(false); setNotice({ type: 'success', text: 'Déconnexion réussie. Vos brouillons restent enregistrés dans la base.' }); await refreshBouquets(); }
    catch (e) { setAccountMenuOpen(false); setNotice({ type: 'error', text: e.message }); }
  };
  const toggleLike = async (bouquet) => {
    if (!isAuthenticated()) { setAuthMode('login'); setAuthOpen(true); setNotice({ type: 'info', text: 'Connectez-vous pour aimer un bouquet.' }); return; }
    try { const result = await postData(`/api/bouquets/${bouquet.id}/like`, {}); setBouquets((rows) => rows.map((b) => b.id === bouquet.id ? { ...b, ...result } : b)); }
    catch (e) { setNotice({ type: 'error', text: e.message }); }
  };
  const showLikes = async (bouquet) => {
    if (!isAuthenticated()) { setAuthOpen(true); setNotice({ type: 'info', text: 'Connectez-vous pour consulter les likes.' }); return; }
    try { const data = await fetchData(`/api/bouquets/${bouquet.id}/likes`); setLikesModal({ bouquet, ...data }); }
    catch (e) { setNotice({ type: 'error', text: e.message }); }
  };
  const openPurchases = async () => {
    setAccountMenuOpen(false);
    try {
      const history = await fetchData('/api/user/purchases');
      setPurchaseHistory(history);
      setPurchasesOpen(true);
    } catch (e) { setNotice({ type: 'error', text: e.message }); }
  };

  const updateFlowerLine = (index, key, value) => setComposer((c) => ({ ...c, flowers: c.flowers.map((line, i) => i === index ? { ...line, [key]: value } : line) }));
  const resetComposer = () => { setComposer({ name: '', description: '', price: '', imageUrl: '', flowers: [{ flowerId: '', quantity: 1 }] }); setImageFile(null); setDraftId(null); setEditingId(null); };
  const saveDraft = async () => {
    if (!user) { setAuthOpen(true); return; }
    setBusy(true);
    try { const form = new FormData(); if (draftId) form.append('id', draftId); form.append('title', composer.name || 'Mon bouquet en préparation'); form.append('data', JSON.stringify(composer)); if (imageFile) form.append('image', imageFile); const saved = await postData('/api/drafts', form); setDraftId(saved.id); await refreshDrafts(); setNotice({ type: 'success', text: 'Brouillon enregistré dans SQLite. Vous pourrez le reprendre après reconnexion.' }); }
    catch (e) { setNotice({ type: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const resumeDraft = (draft) => { try { const data = JSON.parse(draft.data); setComposer({ ...data, imageUrl: data.imageUrl || draft.image || '' }); setDraftId(draft.id); setImageFile(null); setEditingId(null); setComposerOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { setNotice({ type: 'error', text: 'Brouillon illisible.' }); } };
  const editBouquet = (b) => { setComposer({ name: b.name, description: b.description, price: b.price, imageUrl: b.image || '', flowers: (b.flowers || []).map((f) => ({ flowerId: String(f.id), quantity: f.quantity })) }); setEditingId(b.id); setDraftId(null); setImageFile(null); setComposerOpen(true); document.querySelector('.backoffice-section')?.scrollIntoView({ behavior: 'smooth' }); };
  const publishBouquet = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const form = new FormData(); form.append('name', composer.name); form.append('description', composer.description); form.append('price', composer.price); form.append('imageUrl', composer.imageUrl); form.append('flowers', JSON.stringify(composer.flowers.filter((f) => f.flowerId && Number(f.quantity) > 0))); if (imageFile) form.append('image', imageFile);
      if (editingId) {
        await fetchData(`/api/bouquets/${editingId}`, { method: 'PUT', body: form });
      } else await postData('/api/bouquets', form);
      if (draftId) await fetchData(`/api/drafts/${draftId}`, { method: 'DELETE' });
      await refreshBouquets(); await refreshDrafts(); resetComposer(); setComposerOpen(false); setNotice({ type: 'success', text: editingId ? 'Bouquet modifié.' : 'Bouquet publié dans la collection.' });
    } catch (e) { setNotice({ type: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const deleteBouquet = async (id) => { if (!window.confirm('Supprimer ce bouquet ?')) return; try { await fetchData(`/api/bouquets/${id}`, { method: 'DELETE' }); await refreshBouquets(); setNotice({ type: 'success', text: 'Bouquet supprimé.' }); } catch (e) { setNotice({ type: 'error', text: e.message }); } };
  const addToCart = (bouquet, quantity) => {
    if (canManage) return;
    if (!user) { setAuthMode('login'); setAuthOpen(true); setNotice({ type: 'info', text: 'Connectez-vous pour ajouter un bouquet au panier.' }); return; }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) { setNotice({ type: 'error', text: 'Saisissez une quantité entière supérieure ou égale à 1.' }); return; }
    setSelected((old) => ({ ...old, [bouquet.id]: (Number(old[bouquet.id]) || 0) + qty }));
    setNotice({ type: 'success', text: `${bouquet.name} ajouté au panier (${qty} exemplaire${qty > 1 ? 's' : ''}).` });
  };
  const changeCartQuantity = (id, quantity) => setSelected((old) => { const next = { ...old }; if (Number(quantity) <= 0) delete next[id]; else next[id] = Number(quantity); return next; });
  const buySelected = async () => {
    if (!user || canManage) { setNotice({ type: 'error', text: 'Le panier est réservé aux clients connectés.' }); return; }
    if (!cartLines.length) { setNotice({ type: 'error', text: 'Votre panier est vide.' }); return; }
    setBusy(true);
    try { const result = await postData('/api/purchases', { items: cartLines.map((line) => ({ id: line.bouquet.id, quantity: line.quantity })) }); setSelected({}); setCartOpen(false); setNotice({ type: 'success', text: `Commande validée avec succès · ${money(result.total)} · ${new Date(result.transactionDate).toLocaleDateString('fr-FR')}` }); }
    catch (e) { setNotice({ type: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const openCart = async () => { if (!user || canManage) return; setCartOpen(true); };

  return <div className="app-shell">
    <header className="topbar"><div className="nav-inner"><a className="brand" href="#home"><BrandMark /><span>fleur<span className="brand-light">&</span>co.</span></a>
      <nav className="main-nav"><a href="#collection">La collection</a><a href="#story">Notre atelier</a>{canManage && <button className="nav-link" onClick={() => setComposerOpen((v) => !v)}>Back-office</button>}</nav>
      <div className="nav-actions">{!canManage && user && <button className="cart-nav-button" onClick={openCart}>Panier ({cartLines.reduce((n, line) => n + line.quantity, 0)})</button>}{!canManage && user && <span className="likes-indicator">♡ <b>{likedCount}</b></span>}{user ? <div className="account-menu-wrap"><button className="account-name" onClick={() => setAccountMenuOpen((v) => !v)}>{whoIsAuthenticated()} ▾</button>{accountMenuOpen && <div className="account-dropdown">{!canManage && <><button onClick={() => { setAccountMenuOpen(false); openCart(); }}>Mon panier</button><button onClick={openPurchases}>Mes achats</button></>}<button onClick={logout}>Se déconnecter</button></div>}</div> : <button className="button button-dark button-small" onClick={() => { setAuthMode('login'); setAuthOpen(true); }}>{whoIsAuthenticated()} ↗</button>}</div>
    </div></header>
    <main id="home">
      <section className="hero"><div className="hero-copy"><span className="eyebrow"><i /> FLEURS DE SAISON · COMPOSITIONS ARTISANALES</span><h1>Des fleurs qui<br /><em>racontent</em> quelque chose.</h1><p>Des bouquets imaginés avec soin, assemblés à la main et pensés pour les petits comme les grands moments.</p><a className="button button-dark" href="#collection">Découvrir la collection <span>↗</span></a><div className="hero-note"><span className="note-flower">✳</span><span>La beauté est dans<br />les détails.</span></div></div><div className="hero-image-wrap"><img className="hero-image" src="https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=1400&q=90" alt="Bouquet de fleurs fraîches" /><div className="image-stamp"><span>FRAIS</span><strong>✿</strong><span>CHAQUE JOUR</span></div><div className="image-caption">01 — L'art d'offrir</div></div><div className="hero-side-label">FLEURS · ÉMOTIONS · SOUVENIRS</div></section>
      <section className="intro-strip" id="story"><span>01 / L'ATELIER</span><p>Un bouquet n'est jamais juste un bouquet. C'est une attention, un souvenir, une émotion à partager.</p><span className="intro-symbol">✳</span></section>
      <section className="collection-section" id="collection"><div className="section-heading"><div><span className="eyebrow">NOTRE SÉLECTION</span><h2>La collection <em>florale.</em></h2></div><span className="section-count">{String(bouquets.length).padStart(2, '0')} COMPOSITIONS</span></div>
        {notice && <div className={`notice notice-${notice.type}`} role="status"><span>{notice.text}</span><button onClick={() => setNotice(null)}>×</button></div>}
        {loading ? <div className="loading-state">Les fleurs arrivent...</div> : <div className="bouquet-grid">{bouquets.map((b, i) => <article className="bouquet-card" key={b.id}><div className="bouquet-photo-wrap"><img src={imageUrl(b.image)} alt={b.name} className="bouquet-photo" loading="lazy" /><span className="photo-number">0{i + 1}</span>{!canManage && <button className={`heart-button ${b.liked ? 'is-liked' : ''} ${!user ? 'is-disabled' : ''}`} onClick={() => toggleLike(b)} disabled={!user} title={!user ? 'Connectez-vous pour liker' : 'Aimer ce bouquet'} aria-label="Like">{b.liked ? '♥' : '♡'}</button>}</div><div className="bouquet-info"><div className="bouquet-title-line"><h3>{b.name}</h3>{user && <strong>{money(b.price)}</strong>}</div><p>{b.description}</p><div className="flower-tags">{(b.flowers || []).slice(0, 3).map((f) => <span key={f.id}>{f.name} · {f.quantity}</span>)}</div>{!canManage && <div className="card-bottom">{user && <button className="likes-count" onClick={() => showLikes(b)}>{`${b.likes || 0} like(s) · voir les membres`}</button>}<div className="add-cart-controls"><label>Qté <input aria-label={`Quantité ${b.name}`} type="number" min="1" defaultValue="1" id={`qty-${b.id}`} /></label><button className="add-cart-button" onClick={() => addToCart(b, document.getElementById(`qty-${b.id}`)?.value)}>Ajouter au panier ＋</button></div></div>}{canManage && <div className="admin-card-actions"><button onClick={() => editBouquet(b)}>Modifier</button><button onClick={() => deleteBouquet(b.id)}>Supprimer</button></div>}</div></article>)}</div>}
        {!loading && bouquets.length === 0 && <div className="empty-state">Aucun bouquet pour le moment.</div>}
        {!canManage && cartLines.length > 0 && <div className="purchase-bar"><span>{cartLines.reduce((n, line) => n + line.quantity, 0)} article(s) · {money(cartTotal)}</span><button className="button button-dark" onClick={openCart}>Voir le panier ↗</button></div>}
      </section>
      {canManage && <section className="backoffice-section"><div className="section-heading"><div><span className="eyebrow">ESPACE ÉQUIPE</span><h2>Atelier & <em>confection.</em></h2></div><button className="button button-dark" onClick={() => { resetComposer(); setComposerOpen((v) => !v); }}>＋ Nouveau bouquet</button></div>
        {drafts.length > 0 && <div className="draft-panel"><div><h3>Reprendre une confection</h3><p>Brouillons conservés dans SQLite.</p></div><div className="draft-list">{drafts.map((d) => <div className="draft-item" key={d.id}><span>✿ {d.title}</span><button onClick={() => resumeDraft(d)}>Reprendre ↗</button></div>)}</div></div>}
        {composerOpen && <form className="composer" onSubmit={publishBouquet}><div className="composer-head"><div><span className="eyebrow">BACK-OFFICE</span><h3>{editingId ? 'Modifier le bouquet' : 'Composer un bouquet'}</h3></div><button type="button" className="close-button" onClick={() => setComposerOpen(false)}>×</button></div><div className="composer-grid"><label>Nom du bouquet<input required value={composer.name} onChange={(e) => setComposer({ ...composer, name: e.target.value })} /></label><label>Prix (DA)<input required type="number" min="1" value={composer.price} onChange={(e) => setComposer({ ...composer, price: e.target.value })} /></label><label className="wide-field">Description<textarea required rows="2" value={composer.description} onChange={(e) => setComposer({ ...composer, description: e.target.value })} /></label><label className="wide-field">Image du bouquet<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setImageFile(e.target.files?.[0] || null)} /><small>JPG, PNG, WEBP ou GIF · 5 Mo maximum. Envoi au backend.</small></label><label className="wide-field">URL d'image (facultatif)<input value={composer.imageUrl} onChange={(e) => setComposer({ ...composer, imageUrl: e.target.value })} /></label></div><div className="flower-composition"><div className="flower-composition-head"><h4>Composition florale</h4><button type="button" className="text-action" onClick={() => setComposer({ ...composer, flowers: [...composer.flowers, { flowerId: '', quantity: 1 }] })}>＋ Ajouter une fleur</button></div>{composer.flowers.map((line, i) => <div className="flower-line" key={i}><select required value={line.flowerId} onChange={(e) => updateFlowerLine(i, 'flowerId', e.target.value)}><option value="">Choisir une fleur</option>{flowers.map((f) => <option value={f.id} key={f.id}>{f.name}{user ? ` · ${money(f.unitPrice)}` : ''}</option>)}</select><input aria-label="Quantité" type="number" min="1" value={line.quantity} onChange={(e) => updateFlowerLine(i, 'quantity', e.target.value)} /><button type="button" className="remove-line" onClick={() => setComposer({ ...composer, flowers: composer.flowers.filter((_, j) => j !== i) })} disabled={composer.flowers.length === 1}>×</button></div>)}</div><div className="composer-actions"><button type="button" className="button button-outline" onClick={saveDraft} disabled={busy}>Enregistrer le brouillon</button><button type="submit" className="button button-dark" disabled={busy}>{busy ? 'Enregistrement...' : editingId ? 'Enregistrer les modifications' : 'Publier le bouquet ↗'}</button></div></form>}
      </section>}
      <section className="closing-banner"><div className="closing-flower">✳</div><span className="eyebrow">UNE ATTENTION QUI FLEURIT</span><h2>Offrir des fleurs,<br /><em>c'est offrir un peu de soi.</em></h2><a href="#collection" className="button button-light">Trouver mon bouquet ↗</a></section>
    </main>
    <footer className="footer"><a className="brand" href="#home"><BrandMark /><span>fleur<span className="brand-light">&</span>co.</span></a><span>Des compositions faites avec le cœur. © 2026</span><a href="#home">Retour en haut ↑</a></footer>
    {authOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setAuthOpen(false); }}><div className="auth-modal"><button className="close-button modal-close" onClick={() => setAuthOpen(false)}>×</button><BrandMark /><span className="eyebrow">BIENVENUE À L'ATELIER</span><h2>{authMode === 'login' ? 'Ravi de vous revoir.' : 'Rejoignez-nous.'}</h2><p>{authMode === 'login' ? 'Connectez-vous pour retrouver vos favoris et vos commandes.' : 'Créez votre compte floral.'}</p><form onSubmit={submitAuth}>{authMode === 'register' && <label>Nom complet<input required value={authForm.fullName} onChange={(e) => setAuthForm({ ...authForm, fullName: e.target.value })} /></label>}<label>Login<input required value={authForm.login} onChange={(e) => setAuthForm({ ...authForm, login: e.target.value })} /></label><label>Mot de passe<input required type="password" minLength="6" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} /></label><button className="button button-dark auth-submit" disabled={busy}>{busy ? 'Patientez...' : authMode === 'login' ? 'Se connecter ↗' : 'Créer mon compte ↗'}</button></form><button className="auth-switch" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>{authMode === 'login' ? 'Pas encore de compte ? Créer un compte' : 'Déjà inscrit ? Se connecter'}</button><div className="demo-login">Compte employé : <b>admin</b> / <b>admin123</b> · Client : <b>client</b> / <b>client123</b></div></div></div>}
    {likesModal && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setLikesModal(null); }}><div className="auth-modal"><button className="close-button modal-close" onClick={() => setLikesModal(null)}>×</button><span className="eyebrow">COMMUNAUTÉ FLEUR&CO.</span><h2>Les personnes qui aiment <em>{likesModal.bouquet.name}</em></h2><p>{likesModal.count} like(s)</p>{likesModal.users.length ? <ul className="likes-user-list">{likesModal.users.map((u) => <li key={u.id}>♡ {u.fullName}</li>)}</ul> : <p>Pas encore de like pour ce bouquet.</p>}</div></div>}
    {purchasesOpen && !canManage && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setPurchasesOpen(false); }}><div className="auth-modal cart-modal purchase-history-modal"><button className="close-button modal-close" onClick={() => setPurchasesOpen(false)}>×</button><span className="eyebrow">VOTRE COMPTE</span><h2>Mes achats</h2><PurchaseHistory purchases={purchaseHistory} money={money} imageUrl={imageUrl} /></div></div>}
    {cartOpen && !canManage && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setCartOpen(false); }}><div className="auth-modal cart-modal"><button className="close-button modal-close" onClick={() => setCartOpen(false)}>×</button><span className="eyebrow">VOTRE SÉLECTION</span><h2>Mon panier</h2>{cartLines.length ? <><div className="cart-lines">{cartLines.map(({ bouquet, quantity }) => <div className="cart-line" key={bouquet.id}><img src={imageUrl(bouquet.image)} alt={bouquet.name} /><div className="cart-line-details"><strong>{bouquet.name}</strong><span>{money(bouquet.price)} / bouquet</span><div className="cart-flower-details"><b>Composition :</b>{(bouquet.flowers || []).map((flower) => <span key={flower.id}>• {flower.name} — {Number(flower.quantity || 0) * quantity} fleur(s) ({flower.quantity} par bouquet){flower.unitPrice ? ` · ${money(flower.unitPrice)} / fleur · sous-total fleurs : ${money(Number(flower.unitPrice) * Number(flower.quantity || 0) * quantity)}` : ''}</span>)}</div><div className="cart-quantity"><label>Quantité de bouquets <input type="number" min="1" value={quantity} onChange={(e) => changeCartQuantity(bouquet.id, e.target.value)} /></label><strong>Sous-total : {money(Number(bouquet.price) * quantity)}</strong><button onClick={() => changeCartQuantity(bouquet.id, 0)}>Retirer</button></div></div></div>)}</div><div className="cart-total"><span>Total général</span><strong>{money(cartTotal)}</strong></div><button className="button button-dark auth-submit" onClick={buySelected} disabled={busy}>{busy ? 'Validation...' : 'Confirmer la commande ↗'}</button></> : <p>Votre panier est vide. Ajoutez des bouquets depuis la collection.</p>}</div></div>}
  </div>;
}
