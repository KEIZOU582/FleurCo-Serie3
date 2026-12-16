const { Sequelize, DataTypes } = require('sequelize');
const path = require('path');

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: path.join(__dirname, '..', 'database.sqlite'),
  logging: false,
});

const User = sequelize.define('User', {
  login: { type: DataTypes.STRING, allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  fullName: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.STRING, allowNull: false, defaultValue: 'client', validate: { isIn: [['client', 'employé']] } },
});

const Flower = sequelize.define('Flower', {
  name: { type: DataTypes.STRING, allowNull: false, unique: true },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  unitPrice: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
});

const Bouquet = sequelize.define('Bouquet', {
  name: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  price: { type: DataTypes.FLOAT, allowNull: false },
  image: { type: DataTypes.STRING, allowNull: true },
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'published' },
});

const BouquetFlower = sequelize.define('BouquetFlower', {
  quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
});

const Purchase = sequelize.define('Purchase', {
  transactionDate: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  total: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
});

const PurchaseItem = sequelize.define('PurchaseItem', {
  quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  unitPrice: { type: DataTypes.FLOAT, allowNull: false },
});

// Brouillon persistant en base : il reste disponible après fermeture de session.
const Draft = sequelize.define('Draft', {
  title: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Mon bouquet en préparation' },
  data: { type: DataTypes.TEXT, allowNull: false, defaultValue: '{}' },
  image: { type: DataTypes.STRING, allowNull: true },
});

// Liste persistante des JWT révoqués lors d'une déconnexion.
const RevokedToken = sequelize.define('RevokedToken', {
  token: { type: DataTypes.TEXT, primaryKey: true },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
});

User.belongsToMany(Bouquet, { through: 'UserLikedBouquets', as: 'likedBouquets' });
Bouquet.belongsToMany(User, { through: 'UserLikedBouquets', as: 'likedBy' });
Bouquet.belongsToMany(Flower, { through: BouquetFlower, as: 'flowers' });
Flower.belongsToMany(Bouquet, { through: BouquetFlower, as: 'bouquets' });
User.hasMany(Purchase, { foreignKey: { allowNull: false } });
Purchase.belongsTo(User);
Purchase.belongsToMany(Bouquet, { through: PurchaseItem, as: 'bouquets' });
Bouquet.belongsToMany(Purchase, { through: PurchaseItem, as: 'purchases' });
User.hasMany(Draft, { foreignKey: { allowNull: false }, onDelete: 'CASCADE' });
Draft.belongsTo(User);

module.exports = { sequelize, User, Flower, Bouquet, BouquetFlower, Purchase, PurchaseItem, Draft, RevokedToken };
