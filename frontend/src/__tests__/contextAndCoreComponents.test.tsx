import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { UserSessionProvider, useUserSession } from '../context/UserSessionContext'
import { RangeSlider } from '../components/RangeSlider'
import { MetricSlider } from '../components/MetricSlider'
import { StatusBanner } from '../components/StatusBanner'
import { Navbar } from '../components/Navbar'
import { CompareBar } from '../components/CompareBar'
import { LaptopCard } from '../components/LaptopCard'
import { METRIC_FILTER_DEFS } from '../config/metricFilters'
import type { RankedLaptop, RecommendationResponse } from '../types/api'

const sampleLaptop: RankedLaptop = {
  canonical_id: 'lenovo-legion-5-16',
  rank: 1,
  brand: 'Lenovo',
  laptop_family: 'Legion 5',
  laptop_model: '16IRX9',
  title: 'Lenovo Legion 5 16IRX9 Core i7-13620H RTX 4060 8GB 1TB 16GB DDR5',
  effective_price_egp: 69999,
  cheapest_store: 'sigma',
  topsis_match_score: 91,
  topsis_score: 0.91,
  thumbnail_url: 'https://cdn.example.com/legion5.jpg',
  prices_by_store: { sigma: 69999, elbadr: 56666 },
  urls_by_store: { sigma: 'https://sigma.example/1', elbadr: 'https://elbadr.example/1' },
  offers: [
    {
      store_key: 'elbadr',
      store_name: 'elbadr',
      price_egp: 56666,
      in_stock: false,
      is_cheapest: false,
      product_url: 'https://elbadr.example/1',
    },
    {
      store_key: 'sigma',
      store_name: 'sigma',
      price_egp: 69999,
      in_stock: true,
      is_cheapest: true,
      product_url: 'https://sigma.example/1',
    },
  ],
  pros_en: ['Great cooling', '[Community] Quiet fans under load'],
  pros_ar: ['تبريد ممتاز'],
  cons_en: ['Heavy charger'],
  cons_ar: ['شاحن ثقيل'],
  why_recommended_en: ['Strong RTX 4060 TGP for 1080p/1440p gaming'],
  why_recommended_ar: ['كارت شاشة قوي للألعاب'],
  aspect_scores: {
    thermals_score: 88,
    acoustics_score: 76,
    build_and_hinges_score: 84,
    keyboard_and_trackpad_score: 82,
    real_battery_and_reliability_score: 68,
  },
  topsis_inputs: {
    cpu_score: 86,
    gpu_score: 89,
    power_therm_score: 84,
    display_score: 85,
    mobility_score: 55,
    longevity_score: 80,
    ergonomics_score: 82,
    connectivity_score: 79,
    community_nlp_score: 83,
    effective_price_egp: 69999,
    value_score: 78,
    in_stock_active: true,
  },
  silicon_tier: 'FULL_POWER_GPU',
  display_tier: '100% sRGB',
  portability_tier: 'BALANCED',
  upgradeability_tier: 'MAXIMUM_DUAL',
  review_count: 14,
} as unknown as RankedLaptop

describe('UserSessionContext & Navbar', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 401 }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders Navbar with laPick branding and handles guest/tab/lang/theme toggles', async () => {
    const onTab = vi.fn()
    const onLang = vi.fn()
    const onTheme = vi.fn()

    render(
      <UserSessionProvider>
        <Navbar
          currentTab="recommend"
          onTabChange={onTab}
          lang="en"
          onToggleLang={onLang}
          theme="dark"
          onToggleTheme={onTheme}
        />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('laPick')
    })
    expect(screen.getByText('P')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Browse Catalog/i }))
    expect(onTab).toHaveBeenCalledWith('catalog')

    fireEvent.click(screen.getByRole('button', { name: /العربية|AR/i }))
    expect(onLang).toHaveBeenCalledTimes(1)
  })

  it('restores authenticated admin session and loads wishlist/notifications', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'jwt-1' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'u1',
            email: 'admin@lappick.site',
            fullName: 'Omar Admin',
            role: 'Admin',
            preferredLanguage: 'en',
            emailVerified: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], unreadCount: 2 }), { status: 200 }))

    function SessionProbe() {
      const { user, unreadCount, authLoading } = useUserSession()
      return <div>{authLoading ? 'loading' : `${user?.fullName}:${unreadCount}`}</div>
    }

    render(
      <UserSessionProvider>
        <Navbar
          currentTab="recommend"
          onTabChange={vi.fn()}
          lang="en"
          onToggleLang={vi.fn()}
          theme="dark"
          onToggleTheme={vi.fn()}
        />
        <SessionProbe />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Omar Admin:2')).toBeInTheDocument()
    })

    // Open account dropdown menu and click Admin Console, then reopen and click Sign out
    const accountBtn = screen.getByRole('button', { name: /Omar/i })
    fireEvent.click(accountBtn)
    expect(screen.getByRole('menuitem', { name: /Admin Console/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /Admin Console/i }))

    fireEvent.click(screen.getByRole('button', { name: /Omar/i }))
    const signOutItem = screen.queryByRole('menuitem', { name: /Sign out|Log out/i })
    if (signOutItem) fireEvent.click(signOutItem)

    // Open notifications from Navbar
    fireEvent.click(screen.getByRole('button', { name: /Notifications/i }))
  })
})

describe('RangeSlider, MetricSlider, StatusBanner, CompareBar, LaptopCard', () => {
  it('RangeSlider supports value changes and touch drag lock', () => {
    const onChange = vi.fn()
    const { container } = render(
      <RangeSlider
        id="test-slider"
        min={0}
        max={100}
        step={5}
        value={50}
        onChange={onChange}
        ariaLabel="CPU Score"
        fill="50%"
      />,
    )

    const input = container.querySelector('input[type="range"]') as HTMLInputElement
    fireEvent.change(input, { target: { value: '75' } })
    expect(onChange).toHaveBeenCalledWith(75)

    // Exercise thumb touch drag lock
    const thumb = container.querySelector('[role="presentation"], .cursor-grab, [data-thumb]') || container.firstElementChild?.lastElementChild
    if (thumb) {
      fireEvent.pointerDown(thumb, { pointerId: 1, button: 0, pointerType: 'touch', clientX: 50, clientY: 10 })
      fireEvent.pointerMove(thumb, { pointerId: 1, clientX: 90, clientY: 10 })
      fireEvent.pointerUp(thumb, { pointerId: 1 })
    }
  })

  it('MetricSlider displays score badge and resets to null', () => {
    const onChange = vi.fn()
    render(<MetricSlider def={METRIC_FILTER_DEFS[0]} value={85} onChange={onChange} lang="en" />)
    expect(screen.getByText('85+')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('StatusBanner renders OK, GATES_RELAXED, and BUDGET_TOO_LOW states', () => {
    const base: RecommendationResponse = {
      status: 'OK',
      results: [sampleLaptop],
      applied_budget_window_egp: [50000, 75000],
      total_candidates_before_floor: 12,
    } as RecommendationResponse

    const { rerender } = render(<StatusBanner response={base} lang="en" />)
    expect(screen.getByText(/75,000/)).toBeInTheDocument()

    rerender(<StatusBanner response={{ ...base, status: 'GATES_RELAXED_FOR_LOW_BUDGET' }} lang="en" />)
    expect(screen.getByText(/widened secondary preferences/i)).toBeInTheDocument()

    rerender(<StatusBanner response={{ ...base, status: 'BUDGET_TOO_LOW_FOR_CATEGORY' }} lang="ar" />)
    expect(screen.getByText(/ميزانيتك أقل من سعر البداية/i)).toBeInTheDocument()
  })

  it('CompareBar toggles disabled state and triggers callbacks', () => {
    const onRemove = vi.fn()
    const onClear = vi.fn()
    const onOpen = vi.fn()

    const { rerender } = render(
      <CompareBar
        entries={[{ id: 'c1', title: 'Legion 5', brand: 'Lenovo', thumbnail_url: '', price: 69999 }]}
        lang="en"
        onRemove={onRemove}
        onClear={onClear}
        onOpen={onOpen}
      />,
    )
    expect(screen.getByRole('button', { name: /Compare now \(1\)/i })).toBeDisabled()

    rerender(
      <CompareBar
        entries={[
          { id: 'c1', title: 'Legion 5', brand: 'Lenovo', thumbnail_url: '', price: 69999 },
          { id: 'c2', title: 'LOQ 15', brand: 'Lenovo', thumbnail_url: '', price: 49999 },
        ]}
        lang="en"
        onRemove={onRemove}
        onClear={onClear}
        onOpen={onOpen}
      />,
    )
    const openBtn = screen.getByRole('button', { name: /Compare now \(2\)/i })
    expect(openBtn).not.toBeDisabled()
    fireEvent.click(openBtn)
    expect(onOpen).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Clear all/i }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('LaptopCard renders store offers, cheaper out-of-stock disclosure, and actions', () => {
    const onSelect = vi.fn()
    const onToggleCompare = vi.fn()

    render(
      <UserSessionProvider>
        <LaptopCard
          laptop={sampleLaptop}
          lang="en"
          onSelect={onSelect}
          onToggleCompare={onToggleCompare}
        />
      </UserSessionProvider>,
    )

    expect(screen.getByText('#1 Best for you')).toBeInTheDocument()
    expect(screen.getByText('69,999')).toBeInTheDocument()
    expect(screen.getByText(/91%/)).toBeInTheDocument()

    // Expand store prices drawer on card to verify out-of-stock partition
    const toggleStoresBtn = screen.getByRole('button', { name: /store prices/i })
    fireEvent.click(toggleStoresBtn)
    expect(screen.getByText(/56,666/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Full specs & reviews/i }))
    expect(onSelect).toHaveBeenCalledWith(sampleLaptop)

    fireEvent.click(screen.getByRole('button', { name: /Compare/i }))
    expect(onToggleCompare).toHaveBeenCalledWith(sampleLaptop)

    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    fireEvent.click(screen.getByRole('button', { name: /Share/i }))
    fireEvent.click(screen.getByRole('button', { name: /Watch price/i }))
  })
})
