package com.okit.paiement.api.error;

import com.okit.paiement.domain.exception.EtatInvalideException;
import com.okit.paiement.domain.exception.NotFoundException;
import com.okit.paiement.domain.exception.RequeteInvalideException;
import com.okit.paiement.psp.PspIndisponibleException;
import com.okit.paiement.psp.SignatureWebhookInvalideException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** Transforme nos exceptions en réponses HTTP au format ProblemDetail (comme ms-commande / ms-stock). */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(NotFoundException.class)
    ProblemDetail notFound(NotFoundException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
    }

    @ExceptionHandler(RequeteInvalideException.class)
    ProblemDetail requeteInvalide(RequeteInvalideException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
    }

    @ExceptionHandler(EtatInvalideException.class)
    ProblemDetail etatInvalide(EtatInvalideException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
    }

    /** Signature de webhook Stripe absente ou invalide : 400, rien n'est traité. */
    @ExceptionHandler(SignatureWebhookInvalideException.class)
    ProblemDetail signatureInvalide(SignatureWebhookInvalideException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
    }

    /** PSP injoignable / erreur technique : 503, à retenter. */
    @ExceptionHandler(PspIndisponibleException.class)
    ProblemDetail pspIndisponible(PspIndisponibleException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
    }

    /** Deux requêtes simultanées sur la même commande (index d'idempotence / verrou optimiste). */
    @ExceptionHandler({DataIntegrityViolationException.class, ObjectOptimisticLockingFailureException.class})
    ProblemDetail conflit(RuntimeException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "Requête concurrente : réessayez.");
    }
}
