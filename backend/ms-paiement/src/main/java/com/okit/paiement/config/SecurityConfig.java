package com.okit.paiement.config;

import com.okit.paiement.security.RealmRoleJwtAuthenticationConverter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            @Value("${okit.paiement.security.seller-role:SELLER}") String sellerRole,
            @Value("${okit.paiement.security.buyer-role:BUYER}") String buyerRole) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        // Règlement : appelé par ms-commande en transmettant le token de l'acheteur
                        .requestMatchers("/api/v1/payments/process").hasRole(buyerRole)
                        // Remboursement : action d'administration / back-office
                        .requestMatchers("/api/v1/payments/refund").hasRole(sellerRole)
                        // Consultation des paiements côté vendeur
                        .requestMatchers("/api/v1/seller/paiements/**").hasRole(sellerRole)
                        // Facture : l'acheteur consulte la sienne, le vendeur toutes
                        .requestMatchers("/api/v1/invoices/**").hasAnyRole(buyerRole, sellerRole)
                        .anyRequest().denyAll())
                .oauth2ResourceServer(oauth2 -> oauth2.jwt(jwt -> jwt
                        .jwtAuthenticationConverter(new RealmRoleJwtAuthenticationConverter())))
                .build();
    }
}
