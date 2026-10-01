import 'dotenv/config';

/**
 * Récupère la liste des IDs admin depuis le fichier .env
 * @returns {string[]} Liste des IDs admin
 */
export function getAdminIds() {
  const adminIds = process.env.ADMIN_IDS || '';
  return adminIds.split(',').map(id => id.trim()).filter(id => id.length > 0);
}

/**
 * Vérifie si un utilisateur est admin
 * @param {string} userId - L'ID de l'utilisateur à vérifier
 * @returns {boolean} True si l'utilisateur est admin
 */
export function isAdmin(userId) {
  return getAdminIds().includes(userId);
}
