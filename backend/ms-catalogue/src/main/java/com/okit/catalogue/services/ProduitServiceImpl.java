package com.okit.catalogue.services;

import com.okit.catalogue.dto.CatalogueFiltersDto;
import com.okit.catalogue.dto.EquipeDto;
import com.okit.catalogue.dto.MarqueDto;
import com.okit.catalogue.dto.PageResponse;
import com.okit.catalogue.dto.ProduitDetailDto;
import com.okit.catalogue.dto.ProduitInputDto;
import com.okit.catalogue.dto.ProduitSummaryDto;
import com.okit.catalogue.dto.ProduitUpdateInputDto;
import com.okit.catalogue.dto.SaisonDto;
import com.okit.catalogue.dto.TauxTvaDto;
import com.okit.catalogue.entities.Equipe;
import com.okit.catalogue.entities.Marque;
import com.okit.catalogue.entities.Produit;
import com.okit.catalogue.entities.ProduitStatut;
import com.okit.catalogue.entities.Saison;
import com.okit.catalogue.entities.TauxTva;
import com.okit.catalogue.exceptions.BusinessValidationException;
import com.okit.catalogue.exceptions.ResourceNotFoundException;
import com.okit.catalogue.mappers.ProduitMapper;
import com.okit.catalogue.messaging.ProductStatusChangedEvent;
import com.okit.catalogue.repositories.EquipeRepository;
import com.okit.catalogue.repositories.MarqueRepository;
import com.okit.catalogue.repositories.ProduitRepository;
import com.okit.catalogue.repositories.SaisonRepository;
import com.okit.catalogue.repositories.TauxTvaRepository;
import com.okit.catalogue.repositories.VarianteRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class ProduitServiceImpl implements ProduitService {

    private final ProduitRepository produitRepository;
    private final SaisonRepository saisonRepository;
    private final MarqueRepository marqueRepository;
    private final TauxTvaRepository tauxTvaRepository;
    private final EquipeRepository equipeRepository;
    private final VarianteRepository varianteRepository;
    private final ProduitMapper produitMapper;
    private final ApplicationEventPublisher eventPublisher;

    public ProduitServiceImpl(
            ProduitRepository produitRepository,
            SaisonRepository saisonRepository,
            MarqueRepository marqueRepository,
            TauxTvaRepository tauxTvaRepository,
            EquipeRepository equipeRepository,
            VarianteRepository varianteRepository,
            ProduitMapper produitMapper,
            ApplicationEventPublisher eventPublisher
    ) {
        this.produitRepository = produitRepository;
        this.saisonRepository = saisonRepository;
        this.marqueRepository = marqueRepository;
        this.tauxTvaRepository = tauxTvaRepository;
        this.equipeRepository = equipeRepository;
        this.varianteRepository = varianteRepository;
        this.produitMapper = produitMapper;
        this.eventPublisher = eventPublisher;
    }

    @Override
    public PageResponse<ProduitSummaryDto> getProducts(
            Long equipeId,
            Long saisonId,
            Long marqueId,
            ProduitStatut statut,
            Pageable pageable
    ) {
        return getProducts(equipeId, saisonId, marqueId, null, null, null, statut, pageable);
    }

    @Override
    public PageResponse<ProduitSummaryDto> getProducts(
            Long equipeId,
            Long saisonId,
            Long marqueId,
            String equipeNom,
            String saisonNom,
            String marqueNom,
            ProduitStatut statut,
            Pageable pageable
    ) {
        String normalizedEquipeNom = normalizeFilter(equipeNom);
        String normalizedSaisonNom = normalizeFilter(saisonNom);
        String normalizedMarqueNom = normalizeFilter(marqueNom);

        Page<Produit> page;
        if (normalizedEquipeNom == null && normalizedSaisonNom == null && normalizedMarqueNom == null) {
            page = produitRepository.findByFilters(equipeId, saisonId, marqueId, statut, pageable);
        } else {
            page = produitRepository.findByFilters(
                    equipeId,
                    saisonId,
                    marqueId,
                    normalizedEquipeNom,
                    normalizedSaisonNom,
                    normalizedMarqueNom,
                    statut,
                    pageable
            );
        }

        Map<Long, List<Long>> varianteIdsParProduit = chargerVarianteIds(page.getContent());
        Page<ProduitSummaryDto> summaryPage = page.map(produit -> produitMapper.toSummaryDto(
                produit,
                varianteIdsParProduit.getOrDefault(produit.getIdProduit(), List.of())
        ));
        return PageResponse.from(summaryPage);
    }

    private Map<Long, List<Long>> chargerVarianteIds(List<Produit> produits) {
        List<Long> produitIds = produits.stream()
                .map(Produit::getIdProduit)
                .filter(Objects::nonNull)
                .toList();
        if (produitIds.isEmpty()) {
            return Map.of();
        }
        return varianteRepository.findVarianteIdsByProduitIds(produitIds).stream()
                .collect(Collectors.groupingBy(
                        VarianteRepository.VarianteIdView::getProduitId,
                        Collectors.mapping(VarianteRepository.VarianteIdView::getVarianteId, Collectors.toList())
                ));
    }

    @Override
    public CatalogueFiltersDto getAvailableFilters() {
        List<MarqueDto> marques = marqueRepository.findAll().stream()
                .sorted(Comparator.comparing(Marque::getNomMarque, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(m -> new MarqueDto(m.getIdMarque(), m.getNomMarque(), m.getLogoUrl()))
                .toList();

        List<SaisonDto> saisons = saisonRepository.findAll().stream()
                .sorted(Comparator.comparing(Saison::getNom, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(s -> new SaisonDto(s.getIdSaison(), s.getNom()))
                .toList();

        List<EquipeDto> equipes = equipeRepository.findAll().stream()
                .sorted(Comparator.comparing(Equipe::getNom, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .map(e -> new EquipeDto(e.getIdEquipe(), e.getNom(), e.getLogoUrl(), e.getType()))
                .toList();

        List<TauxTvaDto> tauxTva = tauxTvaRepository.findAll().stream()
                .sorted(Comparator.comparing(TauxTva::getTaux, Comparator.nullsLast(Comparator.naturalOrder())))
                .map(t -> new TauxTvaDto(t.getIdTauxTva(), t.getTaux()))
                .toList();

        return new CatalogueFiltersDto(marques, saisons, equipes, tauxTva);
    }

    @Override
    public ProduitDetailDto getProductById(Long id) {
        Produit produit = produitRepository.findWithDetailsByIdProduit(id)
                .or(() -> produitRepository.findById(id))
                .orElseThrow(() -> new ResourceNotFoundException("Produit introuvable avec l'identifiant : " + id));
        return produitMapper.toDetailDto(produit);
    }

    @Override
    @Transactional
    public ProduitDetailDto createProduct(ProduitInputDto input) {
        if (input == null) {
            throw new BusinessValidationException("Les données du produit sont obligatoires");
        }

        Saison saison = saisonRepository.findById(input.idSaison())
                .orElseThrow(() -> new ResourceNotFoundException("Saison introuvable avec l'identifiant : " + input.idSaison()));

        Marque marque = marqueRepository.findById(input.idMarque())
                .orElseThrow(() -> new ResourceNotFoundException("Marque introuvable avec l'identifiant : " + input.idMarque()));

        TauxTva tauxTva = tauxTvaRepository.findById(input.idTauxTVA())
                .orElseThrow(() -> new ResourceNotFoundException("Taux TVA introuvable avec l'identifiant : " + input.idTauxTVA()));

        Equipe equipe = null;
        if (input.idEquipe() != null) {
            equipe = equipeRepository.findById(input.idEquipe())
                    .orElseThrow(() -> new ResourceNotFoundException("Équipe introuvable avec l'identifiant : " + input.idEquipe()));
        }

        Produit entity = produitMapper.toEntity(input, saison, marque, tauxTva, equipe);
        Produit saved = produitRepository.save(entity);
        return produitMapper.toDetailDto(saved);
    }

    @Override
    @Transactional
    public ProduitDetailDto updateProduct(Long id, ProduitUpdateInputDto updateInput) {
        if (updateInput == null) {
            throw new BusinessValidationException("Les données de mise à jour sont obligatoires");
        }

        Produit produit = produitRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Produit introuvable avec l'identifiant : " + id));
        ProduitStatut previousStatus = produit.getStatut();

        if (updateInput.titre() != null) {
            if (updateInput.titre().isBlank()) {
                throw new BusinessValidationException("Le titre ne peut pas être vide");
            }
            produit.setTitre(updateInput.titre());
        }

        if (updateInput.description() != null) {
            produit.setDescription(updateInput.description());
        }

        if (updateInput.prixDeBase() != null) {
            if (updateInput.prixDeBase().compareTo(BigDecimal.ZERO) <= 0) {
                throw new BusinessValidationException("Le prix de base doit être strictement supérieur à 0");
            }
            produit.setPrixDeBase(updateInput.prixDeBase());
        }

        if (updateInput.poids() != null) {
            if (updateInput.poids() <= 0) {
                throw new BusinessValidationException("Le poids doit être strictement supérieur à 0");
            }
            produit.setPoids(updateInput.poids());
        }

        if (updateInput.couleursPrincipales() != null) {
            produit.setCouleursPrincipales(updateInput.couleursPrincipales());
        }

        if (updateInput.impactEnvi() != null) {
            produit.setImpactEnvi(updateInput.impactEnvi());
        }

        if (updateInput.estFlocable() != null) {
            produit.setEstFlocable(updateInput.estFlocable());
        }

        if (updateInput.statut() != null) {
            produit.setStatut(updateInput.statut());
        }

        if (updateInput.photoUrl() != null) {
            produit.setPhotoUrl(updateInput.photoUrl().isBlank() ? null : updateInput.photoUrl().trim());
        }

        Produit saved = produitRepository.save(produit);
        if (updateInput.statut() != null && previousStatus != updateInput.statut()) {
            eventPublisher.publishEvent(ProductStatusChangedEvent.create(
                    saved.getIdProduit(),
                    previousStatus,
                    updateInput.statut()));
        }
        return produitMapper.toDetailDto(saved);
    }

    @Override
    @Transactional
    public void updateStockStatus(Long id, boolean enStock) {
        Produit produit = produitRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Produit introuvable avec l'identifiant : " + id));
        produit.setEnStock(enStock);
        produitRepository.save(produit);
    }

    private static String normalizeFilter(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }
}
