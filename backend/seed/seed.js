const bcrypt = require('bcryptjs');
const { sequelize, User, Flower, Bouquet } = require('../models');

async function seed() {
  await sequelize.sync();
  const [admin] = await User.findOrCreate({
    where: { login: 'admin' },
    defaults: { login: 'admin', passwordHash: await bcrypt.hash('admin123', 10), fullName: 'Employé Administrateur', role: 'employé' },
  });
  await admin.update({ role: 'employé' });
  const [client] = await User.findOrCreate({
    where: { login: 'client' },
    defaults: { login: 'client', passwordHash: await bcrypt.hash('client123', 10), fullName: 'Client Démo', role: 'client' },
  });
  await client.update({ role: 'client' });
  const flowerRows = [
    ['Rose rouge', 'Rose fraîche à longue tige', 250],
    ['Tulipe', 'Tulipe de saison', 180],
    ['Pivoine', 'Pivoine généreuse et parfumée', 450],
    ['Eucalyptus', 'Feuillage décoratif', 120],
    ['Lys blanc', 'Lys élégant', 350],
    ['Gypsophile', 'Petites fleurs blanches légères', 150],
  ];
  const flowers = {};
  for (const [name, description, unitPrice] of flowerRows) {
    const [flower] = await Flower.findOrCreate({ where: { name }, defaults: { name, description, unitPrice } });
    flowers[name] = flower;
  }
  const bouquets = [
    { name: 'Éclat de roses', description: 'Un bouquet intemporel de roses rouges et de feuillage délicat.', price: 4200, image: 'https://images.unsplash.com/photo-1494972308805-463bc619d34e?auto=format&fit=crop&w=1000&q=85', flowers: [['Rose rouge', 12], ['Eucalyptus', 3], ['Gypsophile', 2]] },
    { name: 'Matin pastel', description: 'Des tulipes douces pour illuminer chaque instant.', price: 3600, image: 'https://images.unsplash.com/photo-1520763185298-1b434c919102?auto=format&fit=crop&w=1000&q=85', flowers: [['Tulipe', 15], ['Eucalyptus', 2]] },
    { name: 'Jardin de pivoines', description: 'Une composition généreuse, romantique et délicatement parfumée.', price: 5900, image: 'https://images.unsplash.com/photo-1563241527-3004b7be0ffd?auto=format&fit=crop&w=1000&q=85', flowers: [['Pivoine', 8], ['Gypsophile', 2]] },
    { name: 'Pure élégance', description: 'La beauté sculpturale des lys blancs et du feuillage.', price: 4800, image: 'https://images.unsplash.com/photo-1525310072745-f49212b5ac6d?auto=format&fit=crop&w=1000&q=85', flowers: [['Lys blanc', 7], ['Eucalyptus', 4]] },
  ];
  for (const item of bouquets) {
    const [bouquet, created] = await Bouquet.findOrCreate({ where: { name: item.name }, defaults: { name: item.name, description: item.description, price: item.price, image: item.image, status: 'published' } });
    if (created) {
      for (const [name, quantity] of item.flowers) await bouquet.addFlower(flowers[name], { through: { quantity } });
    }
  }
  console.log(`Données de démonstration vérifiées. Employé : ${admin.login} / admin123 · Client : ${client.login} / client123`);
}

if (require.main === module) seed().then(() => sequelize.close()).catch((err) => { console.error(err); process.exit(1); });
module.exports = seed;
