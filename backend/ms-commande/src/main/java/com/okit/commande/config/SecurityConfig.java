package com.okit.commande.config;

import com.okit.commande.security.RealmRoleJwtAuthenticationConverter;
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
            @Value("${okit.commande.security.seller-role:SELLER}") String sellerRole,
            @Value("${okit.commande.security.buyer-role:BUYER}") String buyerRole) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(authorize -> authorize
                        // Page d'erreur interne de Spring : sans ça, toute erreur 500 non gérée
                        // ressort en 403 et masque la vraie cause.
                        .requestMatchers("/error").permitAll()
                        .requestMatchers("/actuator/health","/actuator/health/**", "/actuator/info", "/actuator/prometheus").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        .requestMatchers("/api/v1/seller/commandes/**").hasRole(sellerRole)
                        .requestMatchers("/api/v1/panier/**", "/api/v1/commandes/**").hasRole(buyerRole)
                        .anyRequest().denyAll())
                .oauth2ResourceServer(oauth2 -> oauth2.jwt(jwt -> jwt
                        .jwtAuthenticationConverter(new RealmRoleJwtAuthenticationConverter())))
                .build();
    }
}
