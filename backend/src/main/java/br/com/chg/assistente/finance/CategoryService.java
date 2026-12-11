package br.com.chg.assistente.finance;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.CategoryRequest;
import br.com.chg.assistente.finance.FinanceDtos.CategoryResponse;
import br.com.chg.assistente.shared.web.ApiException;

@Service
public class CategoryService {

	/** Conjunto inicial opcional, criado só quando o usuário pede (não há dados financeiros fictícios). */
	static final List<String> DEFAULT_EXPENSES = List.of("Moradia", "Alimentação", "Transporte", "Saúde", "Educação",
			"Lazer", "Assinaturas", "Compras", "Contas da casa", "Outros");

	static final List<String> DEFAULT_INCOMES = List.of("Salário", "Renda extra", "Outros");

	private final CategoryRepository categories;

	CategoryService(CategoryRepository categories) {
		this.categories = categories;
	}

	@Transactional(readOnly = true)
	public List<CategoryResponse> list(UUID userId) {
		return categories.findByUserIdOrderByKindAscNameAsc(userId).stream().map(CategoryResponse::of).toList();
	}

	@Transactional
	public CategoryResponse create(UUID userId, CategoryRequest request) {
		if (categories.existsByUserIdAndKindAndNameIgnoreCase(userId, request.kind(), request.name().trim())) {
			throw duplicate();
		}
		Category c = new Category(userId, request.name(), request.kind());
		c.apply(request);
		return CategoryResponse.of(categories.save(c));
	}

	@Transactional
	public CategoryResponse update(UUID userId, UUID id, CategoryRequest request) {
		Category c = require(userId, id);
		if (categories.existsByUserIdAndKindAndNameIgnoreCaseAndIdNot(userId, request.kind(), request.name().trim(),
				id)) {
			throw duplicate();
		}
		c.apply(request);
		return CategoryResponse.of(c);
	}

	/** Lançamentos da categoria ficam sem categoria; limites dela são removidos. */
	@Transactional
	public void delete(UUID userId, UUID id) {
		categories.delete(require(userId, id));
	}

	@Transactional
	public List<CategoryResponse> createDefaults(UUID userId) {
		if (categories.countByUserId(userId) > 0) {
			throw ApiException.conflict("CATEGORIES_EXIST", "Você já tem categorias.");
		}
		DEFAULT_EXPENSES.forEach(n -> categories.save(new Category(userId, n, FinKind.EXPENSE)));
		DEFAULT_INCOMES.forEach(n -> categories.save(new Category(userId, n, FinKind.INCOME)));
		return list(userId);
	}

	Category require(UUID userId, UUID id) {
		return categories.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("CATEGORY_NOT_FOUND", "Categoria não encontrada."));
	}

	/** Garante que a categoria existe, é do usuário e combina com o tipo do lançamento. */
	void requireCompatible(UUID userId, UUID categoryId, FinKind kind) {
		if (categoryId == null) {
			return;
		}
		Category c = categories.findByIdAndUserId(categoryId, userId)
			.orElseThrow(() -> ApiException.badRequest("CATEGORY_NOT_FOUND", "Categoria não encontrada."));
		if (c.getKind() != kind) {
			throw ApiException.badRequest("CATEGORY_KIND", "A categoria não é do mesmo tipo do lançamento.");
		}
	}

	Map<UUID, Category> byId(UUID userId) {
		return categories.findByUserIdOrderByKindAscNameAsc(userId)
			.stream()
			.collect(Collectors.toMap(Category::getId, Function.identity()));
	}

	private static ApiException duplicate() {
		return ApiException.conflict("CATEGORY_EXISTS", "Já existe uma categoria com esse nome.");
	}
}
