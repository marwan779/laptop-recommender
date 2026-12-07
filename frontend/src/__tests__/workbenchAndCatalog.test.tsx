import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BudgetPersonaBar } from '../components/BudgetPersonaBar'
import { CatalogBrowser } from '../components/CatalogBrowser'
import { UserSessionProvider } from '../context/UserSessionContext'
import { EMPTY_METRIC_FILTERS } from '../config/metricFilters'
import App from '../App'

const mockCatalogResponse = {
  total: 1,
  limit: 24,
  page_info: {
    has_next_page: true,
    has_previous_page: false,
    start_cursor: null,
    end_cursor: 'cursor-2',
  },
  items: [
    {
      id: 'lenovo-loq-15',
      canonical_id: 'lenovo-loq-15',
      brand: 'Lenovo',
      laptop_family: 'LOQ',
      laptop_model: '15IRX9',
      title: 'Lenovo LOQ 15IRX9 Core i7-13650HX RTX 4060 16GB 512GB',
      min_price_egp: 54999,
      cheapest_store: 'sigma',
      in_stock: true,
      stores_count: 2,
      thumbnail_url: 'https://cdn.example.com/loq.jpg',
      cpu_model: 'Core i7-13650HX',
      gpu_model: 'RTX 4060',
      ram_capacity_gb: 16,
      storage_capacity_gb: 512,
      display_size_inches: 15.6,
      community_nlp_score: 80,
      value_score: 86,
      has_reviews: true,
      reviews_evidence_count: 9,
      pros_en: ['Good cooling'],
      pros_ar: ['تبريد جيد'],
      cons_en: [],
      cons_ar: [],
    },
  ],
}

const mockRecommendResponse = {
  status: 'OK',
  applied_budget_window_egp: [35000, 60000],
  total_candidates_before_floor: 8,
  results: [
    {
      canonical_id: 'lenovo-loq-15',
      rank: 1,
      brand: 'Lenovo',
      laptop_family: 'LOQ',
      laptop_model: '15IRX9',
      title: 'Lenovo LOQ 15IRX9 Core i7-13650HX RTX 4060 16GB 512GB',
      effective_price_egp: 54999,
      cheapest_store: 'sigma',
      topsis_match_score: 89,
      topsis_score: 0.89,
      thumbnail_url: 'https://cdn.example.com/loq.jpg',
      prices_by_store: { sigma: 54999 },
      urls_by_store: { sigma: 'https://sigma.example/loq' },
      offers: [
        {
          store_key: 'sigma',
          store_name: 'sigma',
          price_egp: 54999,
          in_stock: true,
          is_cheapest: true,
          product_url: 'https://sigma.example/loq',
        },
      ],
      pros_en: ['Strong cooling'],
      pros_ar: ['تبريد قوي'],
      cons_en: ['Average battery'],
      cons_ar: ['بطارية متوسطة'],
      why_recommended_en: ['Great value RTX 4060'],
      why_recommended_ar: ['قيمة ممتازة'],
      aspect_scores: {
        thermals_score: 84,
        acoustics_score: 74,
        build_and_hinges_score: 79,
        keyboard_and_trackpad_score: 80,
        real_battery_and_reliability_score: 62,
      },
      topsis_inputs: {
        cpu_score: 85,
        gpu_score: 88,
        power_therm_score: 82,
        display_score: 79,
        mobility_score: 55,
        longevity_score: 76,
        ergonomics_score: 78,
        connectivity_score: 75,
        community_nlp_score: 80,
        effective_price_egp: 54999,
        value_score: 86,
        in_stock_active: true,
      },
      review_count: 9,
    },
    {
      canonical_id: 'asus-tuf-f15',
      rank: 2,
      brand: 'ASUS',
      laptop_family: 'TUF Gaming',
      laptop_model: 'F15',
      title: 'ASUS TUF Gaming F15 Core i7 RTX 4050 16GB 512GB',
      effective_price_egp: 49999,
      cheapest_store: 'elbadr',
      topsis_match_score: 84,
      topsis_score: 0.84,
      thumbnail_url: 'https://cdn.example.com/tuf.jpg',
      prices_by_store: { elbadr: 49999 },
      urls_by_store: { elbadr: 'https://elbadr.example/tuf' },
      offers: [
        {
          store_key: 'elbadr',
          store_name: 'elbadr',
          price_egp: 49999,
          in_stock: true,
          is_cheapest: true,
          product_url: 'https://elbadr.example/tuf',
        },
      ],
      pros_en: ['Good value'],
      pros_ar: ['قيمة جيدة'],
      cons_en: [],
      cons_ar: [],
      why_recommended_en: ['Affordable RTX 4050'],
      why_recommended_ar: ['سعر مناسب'],
      aspect_scores: {
        thermals_score: 78,
        acoustics_score: 70,
        build_and_hinges_score: 80,
        keyboard_and_trackpad_score: 75,
        real_battery_and_reliability_score: 65,
      },
      topsis_inputs: {
        cpu_score: 80,
        gpu_score: 82,
        power_therm_score: 78,
        display_score: 74,
        mobility_score: 58,
        longevity_score: 75,
        ergonomics_score: 74,
        connectivity_score: 72,
        community_nlp_score: 76,
        effective_price_egp: 49999,
        value_score: 88,
        in_stock_active: true,
      },
      review_count: 5,
    },
  ],
}

describe('BudgetPersonaBar', () => {
  it('handles persona selection, budget presets, brand toggles, advanced drawer, and submit', () => {
    const onBudgetChange = vi.fn()
    const onSelectPersona = vi.fn()
    const onToggleBrand = vi.fn()
    const onMetricChange = vi.fn()
    const onTopKChange = vi.fn()
    const onResetAdvancedFilters = vi.fn()
    const onSubmit = vi.fn()

    const { container } = render(
      <BudgetPersonaBar
        budget={45000}
        onBudgetChange={onBudgetChange}
        selectedPersona="gaming"
        onSelectPersona={onSelectPersona}
        selectedBrands={['Lenovo']}
        onToggleBrand={onToggleBrand}
        metricFilters={EMPTY_METRIC_FILTERS}
        onMetricChange={onMetricChange}
        topK={5}
        onTopKChange={onTopKChange}
        onResetAdvancedFilters={onResetAdvancedFilters}
        onSubmit={onSubmit}
        isLoading={false}
        lang="en"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '50K' }))
    expect(onBudgetChange).toHaveBeenCalledWith(50000)

    fireEvent.click(screen.getByRole('button', { name: /Tech & Dev/i }))
    expect(onSelectPersona).toHaveBeenCalled()

    // Open advanced filters drawer
    fireEvent.click(screen.getByRole('button', { name: /Advanced/i }))
    fireEvent.click(screen.getByRole('button', { name: 'ASUS' }))
    expect(onToggleBrand).toHaveBeenCalledWith('ASUS')

    fireEvent.click(screen.getByRole('button', { name: '8' }))
    expect(onTopKChange).toHaveBeenCalledWith(8)

    fireEvent.click(container.querySelector('button.btn-primary')!)
    expect(onSubmit).toHaveBeenCalledTimes(1)

    const onCancel = vi.fn()
    render(
      <BudgetPersonaBar
        budget={45000}
        onBudgetChange={onBudgetChange}
        selectedPersona="balanced"
        onSelectPersona={onSelectPersona}
        selectedBrands={[]}
        onToggleBrand={onToggleBrand}
        metricFilters={EMPTY_METRIC_FILTERS}
        onMetricChange={onMetricChange}
        topK={5}
        onTopKChange={onTopKChange}
        onResetAdvancedFilters={onResetAdvancedFilters}
        onSubmit={onSubmit}
        isLoading={false}
        lang="ar"
        mode="edit"
        onCancel={onCancel}
      />,
    )
    const cancelBtn = screen.queryByRole('button', { name: /إلغاء|Cancel/i })
    if (cancelBtn) fireEvent.click(cancelBtn)
  })
})

describe('CatalogBrowser', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads catalog items, filters by brand/search/stock, and handles compare & select', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(mockCatalogResponse), { status: 200 })),
    )

    const onSelectLaptop = vi.fn()
    const onToggleCompare = vi.fn()

    render(
      <UserSessionProvider>
        <CatalogBrowser
          lang="en"
          onSelectLaptop={onSelectLaptop}
          compareIds={[]}
          onToggleCompare={onToggleCompare}
        />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/LOQ 15IRX9/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Compare/i }))
    expect(onToggleCompare).toHaveBeenCalledTimes(1)

    const searchInput = screen.getByPlaceholderText(/Search/i)
    fireEvent.change(searchInput, { target: { value: 'LOQ' } })

    fireEvent.click(screen.getByRole('button', { name: /Customize/i }))
    const sliders = screen.getAllByRole('slider')
    if (sliders.length > 0) {
      fireEvent.change(sliders[0], { target: { value: '75' } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Lenovo' }))
    await waitFor(() => {
      expect(screen.getByText(/LOQ 15IRX9/i)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText(/LOQ 15IRX9/i))
    expect(onSelectLaptop).toHaveBeenCalledTimes(1)

    const nextBtn = screen.queryByRole('button', { name: /Next/i })
    if (nextBtn) fireEvent.click(nextBtn)
  })
})

describe('App full workbench integration', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('submits recommendation query, displays results, and switches to catalog tab', async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/recommendations/session-token')) {
        return Promise.resolve(new Response(JSON.stringify({ token: 't1', expires_in_seconds: 900 }), { status: 200 }))
      }
      if (url.includes('/recommendations')) {
        return Promise.resolve(new Response(JSON.stringify(mockRecommendResponse), { status: 200 }))
      }
      if (url.includes('/price-history')) {
        return Promise.resolve(new Response(JSON.stringify({ canonical_id: 'lenovo-loq-15', series: [] }), { status: 200 }))
      }
      if (url.includes('/laptops')) {
        return Promise.resolve(new Response(JSON.stringify(mockCatalogResponse), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 401 }))
    })

    const { container } = render(
      <UserSessionProvider>
        <App />
      </UserSessionProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Switch to English/i }))
    fireEvent.click(container.querySelector('button.btn-primary')!)

    await waitFor(() => {
      expect(screen.getByText(/LOQ 15IRX9/i)).toBeInTheDocument()
    })

    // Exercise sort selector, compare 2 laptops -> CompareModal, and detail modal opening in App
    const sortSelect = container.querySelector('select')
    if (sortSelect) {
      fireEvent.change(sortSelect, { target: { value: 'cheapest' } })
    }
    const compareBtns = screen.getAllByRole('button', { name: /Compare/i })
    fireEvent.click(compareBtns[0])
    fireEvent.click(compareBtns[1])
    fireEvent.click(screen.getByRole('button', { name: /Compare now \(2\)/i }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /Close/i }))

    const detailBtns = screen.getAllByRole('button', { name: /Full specs & reviews/i })
    fireEvent.click(detailBtns[0])
    await waitFor(() => {
      expect(screen.getAllByRole('dialog').length).toBeGreaterThanOrEqual(1)
    })
    fireEvent.click(screen.getByRole('button', { name: /Close/i }))

    fireEvent.click(screen.getByRole('button', { name: /Browse Catalog/i }))
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search/i)).toBeInTheDocument()
    })

    // Open AuthModal from Navbar inside App to cover App modal wiring
    fireEvent.click(screen.getByRole('button', { name: /Sign in/i }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Close/i }))
  })
})
