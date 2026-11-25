package com.okit.paiement;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class MsPaiementApplication {

    public static void main(String[] args) {
        SpringApplication.run(MsPaiementApplication.class, args);
    }
}
