ARG KEYCLOAK_VERSION=26.8.2
ARG GUAVA_VERSION=33.7.2-jre

FROM maven:3.9.9-eclipse-temurin-21 AS extension-builder

ARG GUAVA_VERSION

WORKDIR /build
COPY extensions/direct-realm-roles/pom.xml ./pom.xml
COPY extensions/direct-realm-roles/src ./src
RUN mvn --batch-mode package -DskipTests
RUN mvn --batch-mode dependency:copy \
    -Dartifact=com.google.guava:guava:${GUAVA_VERSION} \
    -DoutputDirectory=/build/security-libs

FROM quay.io/keycloak/keycloak:${KEYCLOAK_VERSION} AS builder

ARG GUAVA_VERSION

ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_METRICS_ENABLED=true

WORKDIR /opt/keycloak
COPY --from=extension-builder /build/target/keycloak-direct-realm-roles-0.1.0.jar /opt/keycloak/providers/
COPY --from=extension-builder /build/security-libs/guava-${GUAVA_VERSION}.jar /opt/keycloak/lib/lib/main/com.google.guava.guava-33.6.0-jre.jar
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:${KEYCLOAK_VERSION}

COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY themes/ /opt/keycloak/themes/
COPY reconcile-kubernetes-realm.sh /opt/keycloak/bin/reconcile-kubernetes-realm.sh

ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
