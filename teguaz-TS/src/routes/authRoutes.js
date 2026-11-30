import express from 'express';
import { authController } from '../controllers/authController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { validate, schemas } from '../validators/index.js';

const router = express.Router();

router.post('/signup', validate(schemas.auth.signup), authController.signup);
router.post('/login',  validate(schemas.auth.login),  authController.login);
router.get('/me', authenticateToken, authController.getMe);
router.post('/change-password', authenticateToken, validate(schemas.auth.changePassword), authController.changePassword);
router.post('/send-phone-verification', authenticateToken, validate(schemas.auth.sendPhoneVerification), authController.sendPhoneVerification);
router.post('/verify-phone', authenticateToken, validate(schemas.auth.verifyPhone), authController.verifyPhone);
router.post('/verify-pending-registration', validate(schemas.auth.verifyPendingRegistration), authController.verifyPendingRegistration);
router.post('/resend-pending-registration', validate(schemas.auth.resendPendingRegistration), authController.resendPendingRegistration);

export default router;
