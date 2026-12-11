package br.com.chg.assistente.images;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ImageRepository extends JpaRepository<StoredImage, UUID> {

	Optional<StoredImage> findByIdAndUserId(UUID id, UUID userId);

	List<StoredImage> findByUserId(UUID userId);
}
