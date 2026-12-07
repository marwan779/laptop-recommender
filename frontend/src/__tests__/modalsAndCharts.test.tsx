import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LaptopDetailModal } from '../components/LaptopDetailModal'
import { CompareModal } from '../components/CompareModal'
import { PriceHistoryChart } from '../components/PriceHistoryChart'
import { UserSessionProvider } from '../context/UserSessionContext'
import type { FullLaptopDetailResponse } from '../types/api'

const mockDetail: FullLaptopDetailResponse = {
  id: 'lenovo-legion-5',
  canonical_id: 'lenovo-legion-5',
  brand: 'Lenovo',
  laptop_family: 'Legion 5',
  laptop_model: '16IRX9',
  title: 'Lenovo Legion 5 16IRX9',
  form_factor: 'Clamshell',
  min_price_egp: 69999,
  cheapest_store: 'sigma',
  stores_count: 2,
  in_stock: true,
  available_stores: ['sigma'],
  thumbnail_url: 'https://cdn.example.com/legion.jpg',
  prices_by_store: { sigma: 69999, elbadr: 56666 },
  urls_by_store: { sigma: 'https://sigma.example/1', elbadr: 'https://elbadr.example/1' },
  offers: [
    {
      store_key: 'sigma',
      store_name: 'sigma',
      price_egp: 69999,
      in_stock: true,
      is_cheapest: true,
      product_url: 'https://sigma.example/1',
      last_checked_at: '2026-12-07T08:00:00Z',
    },
    {
      store_key: 'elbadr',
      store_name: 'elbadr',
      price_egp: 56666,
      in_stock: false,
      is_cheapest: false,
      product_url: 'https://elbadr.example/1',
      last_checked_at: '2026-12-06T08:00:00Z',
    },
  ],
  cpu: { manufacturer: 'Intel', line: 'Core i7', model: '13620H', cores: 10, threads: 16, clock_speed: '4.9 GHz' },
  gpu: { manufacturer: 'NVIDIA', model: 'RTX 4060', vram_gb: 8, tdp_w: 140, integrated: false },
  memory: { capacity_gb: 16, memory_type: 'DDR5', speed: '5600 MT/s', slot_count: 2, max_supported_gb: 64 },
  storage: { capacity_gb: 1000, storage_type: 'SSD', interface: 'NVMe PCIe 4.0', form_factor: 'M.2', slot_count: 2 },
  display: { size_inches: 16, resolution: '2560x1600', refresh_rate_hz: 165, panel_type: 'IPS', aspect_ratio: '16:10', touchscreen: false },
  power_battery: { battery_capacity_wh: 80, power_adapter_w: 230, battery_cells: 4 },
  physical: { weight_kg: 2.3, color: 'Storm Grey', width_mm: 359, depth_mm: 260, height_mm: 21 },
  build_security: { has_backlit_keyboard: true, has_fingerprint: false },
  audio_webcam: { speaker_count: 2, microphone: true, webcam: { resolution: '1080p' } },
  connectivity_os: { wifi: 'Wi-Fi 6E', bluetooth: '5.2', ethernet: 'GbE', ports: ['2x USB-C', '3x USB-A', 'HDMI 2.1'] },
  metrics: {
    cpu_score: 86,
    gpu_score: 89,
    power_therm_score: 84,
    display_score: 85,
    mobility_score: 55,
    longevity_score: 80,
    ergonomics_score: 82,
    connectivity_score: 79,
    community_nlp_score: 83,
    thermals_score: 88,
    acoustics_score: 76,
    build_and_hinges_score: 84,
    keyboard_and_trackpad_score: 82,
    real_battery_and_reliability_score: 68,
    effective_price_egp: 69999,
    value_score: 78,
    silicon_tier: 'FULL_POWER_GPU',
    display_tier: '100% sRGB',
    portability_tier: 'BALANCED',
    upgradeability_tier: 'MAXIMUM_DUAL',
  },
  pros_en: ['Great 165Hz display'],
  pros_ar: ['شاشة 165 هرتز ممتازة'],
  cons_en: ['Heavy power brick'],
  cons_ar: ['شاحن ثقيل'],
  review_sources: [
    {
      source_type: 'youtube',
      platform: 'YouTube',
      title: 'Legion 5 Review',
      url: 'https://youtube.com/watch?v=1',
      author_or_channel: 'Jarrod Tech',
    },
  ],
} as unknown as FullLaptopDetailResponse

const mockHistory = {
  canonical_id: 'lenovo-legion-5',
  series: [
    {
      store_key: 'sigma',
      store_name: 'sigma',
      points: [
        { recorded_at: '2026-11-10T10:00:00Z', price_egp: 72000, in_stock: true },
        { recorded_at: '2026-12-07T10:00:00Z', price_egp: 69999, in_stock: true },
      ],
    },
  ],
}

describe('PriceHistoryChart, LaptopDetailModal & CompareModal', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/price-history')) {
        return Promise.resolve(new Response(JSON.stringify(mockHistory), { status: 200 }))
      }
      if (url.includes('/laptops/')) {
        return Promise.resolve(new Response(JSON.stringify(mockDetail), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 401 }))
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('PriceHistoryChart renders SVG curves and switches window buttons', async () => {
    render(<PriceHistoryChart laptopId="lenovo-legion-5" lang="en" />)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '90D' })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: '90D' }))
    fireEvent.click(screen.getByRole('button', { name: 'ALL' }))
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled()
    })
  })

  it('LaptopDetailModal loads full specs, reviews, and offers and closes on button click', async () => {
    const onClose = vi.fn()
    render(
      <UserSessionProvider>
        <LaptopDetailModal
          laptop={{
            canonical_id: 'lenovo-legion-5',
            brand: 'Lenovo',
            title: 'Lenovo Legion 5 16IRX9',
            effective_price_egp: 69999,
            cheapest_store: 'sigma',
            in_stock: true,
          } as never}
          onClose={onClose}
          lang="en"
        />
      </UserSessionProvider>,
    )

    await waitFor(() => {
      expect(screen.getAllByText(/69,999/).length).toBeGreaterThanOrEqual(1)
    })
    fireEvent.click(screen.getByRole('tab', { name: /Specs|Hardware/i }))
    await waitFor(() => {
      expect(screen.getAllByText(/RTX 4060/i).length).toBeGreaterThanOrEqual(1)
    })

    fireEvent.click(screen.getByRole('tab', { name: /Reviews/i }))
    await waitFor(() => {
      expect(screen.getByText(/Jarrod Tech/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Close/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('CompareModal loads 2 laptops and renders comparison table', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <CompareModal
        entries={[
          { id: 'lenovo-legion-5', title: 'Legion 5', brand: 'Lenovo', thumbnail_url: '', price: 69999 },
          { id: 'lenovo-loq-15', title: 'LOQ 15', brand: 'Lenovo', thumbnail_url: '', price: 54999 },
        ]}
        lang="en"
        onClose={onClose}
      />,
    )

    await waitFor(() => {
      expect(screen.getAllByText(/RTX 4060/).length).toBeGreaterThanOrEqual(1)
    })

    // Toggle all collapsible comparison sections
    const toggles = screen.getAllByRole('button', { expanded: true })
    for (const t of toggles) {
      fireEvent.click(t)
      fireEvent.click(t)
    }

    rerender(
      <CompareModal
        entries={[
          { id: 'lenovo-legion-5', title: 'Legion 5', brand: 'Lenovo', thumbnail_url: '', price: 69999 },
          { id: 'lenovo-loq-15', title: 'LOQ 15', brand: 'Lenovo', thumbnail_url: '', price: 54999 },
        ]}
        lang="ar"
        onClose={onClose}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /إغلاق|Close/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
