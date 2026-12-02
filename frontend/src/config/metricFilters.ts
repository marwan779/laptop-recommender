import type { MetricFilterKey } from '../types/api'

export interface MetricFilterDef {
  key: MetricFilterKey
  scoreKey: string
  labelAr: string
  labelEn: string
  descAr: string
  descEn: string
  group: 'experience' | 'performance'
}

export type ScoreTier = {
  label: string
  colorClass: string
  badgeClass: string
  accentClass: string
}

/**
 * Optional 0-100 metric gates shared by the catalog browser and the
 * recommendation advanced drawer. Aspect scores come from real-world review
 * NLP; hardware scores come from benchmark modeling.
 */
export const METRIC_FILTER_DEFS: MetricFilterDef[] = [
  {
    key: 'min_acoustics_score',
    scoreKey: 'acoustics_score',
    labelAr: 'الهدوء والمراوح',
    labelEn: 'Acoustics / Fan Noise',
    descAr: 'مدى هدوء المراوح أثناء العمل أو اللعب',
    descEn: 'How quiet the fans stay under everyday or heavy load',
    group: 'experience',
  },
  {
    key: 'min_thermals_score',
    scoreKey: 'thermals_score',
    labelAr: 'التبريد تحت الحمل',
    labelEn: 'Cooling / Thermals',
    descAr: 'قدرة الجهاز على الحفاظ على حرارة منخفضة مع الضغط',
    descEn: 'Keeps chassis and keyboard cool under sustained load',
    group: 'experience',
  },
  {
    key: 'min_battery_score',
    scoreKey: 'real_battery_and_reliability_score',
    labelAr: 'عمر البطارية الحقيقي',
    labelEn: 'Real Battery Life',
    descAr: 'ساعات التشغيل الفعلية بعيداً عن الشاحن',
    descEn: 'Real-world hours away from a power outlet',
    group: 'experience',
  },
  {
    key: 'min_build_score',
    scoreKey: 'build_and_hinges_score',
    labelAr: 'الخامة والمفصلات',
    labelEn: 'Build & Hinges',
    descAr: 'متانة الهيكل والمفصلات وجودة التصنيع',
    descEn: 'Chassis rigidity, hinge durability, and materials',
    group: 'experience',
  },
  {
    key: 'min_keyboard_score',
    scoreKey: 'keyboard_and_trackpad_score',
    labelAr: 'الكيبورد والتاتش باد',
    labelEn: 'Keyboard & Trackpad',
    descAr: 'راحة الكتابة ودقة لوحة اللمس',
    descEn: 'Typing comfort, key travel, and trackpad precision',
    group: 'experience',
  },
  {
    key: 'min_cpu_score',
    scoreKey: 'cpu_score',
    labelAr: 'قوة المعالج',
    labelEn: 'CPU Benchmark',
    descAr: 'سرعة المعالج في المهام الثقيلة والبرمجة',
    descEn: 'Processor speed for multitasking, compiling, and apps',
    group: 'performance',
  },
  {
    key: 'min_gpu_score',
    scoreKey: 'gpu_score',
    labelAr: 'قوة كارت الشاشة',
    labelEn: 'GPU 3D Power',
    descAr: 'قوة الرسوميات للألعاب والمونتاج والذكاء الاصطناعي',
    descEn: 'Graphics power for gaming, 3D, video, and AI tasks',
    group: 'performance',
  },
  {
    key: 'min_display_score',
    scoreKey: 'display_score',
    labelAr: 'جودة وألوان الشاشة',
    labelEn: 'Display Quality',
    descAr: 'دقة الألوان والسطوع ومعدل التحديث',
    descEn: 'Color accuracy, brightness, sharpness, and refresh rate',
    group: 'performance',
  },
  {
    key: 'min_value_score',
    scoreKey: 'value_score',
    labelAr: 'القيمة مقابل السعر',
    labelEn: 'Value for Money',
    descAr: 'توازن المواصفات مقارنة بالسعر في السوق المصري',
    descEn: 'Specs and quality relative to Egypt retail price',
    group: 'performance',
  },
]

export const EMPTY_METRIC_FILTERS: Record<MetricFilterKey, number | null> = {
  min_acoustics_score: null,
  min_thermals_score: null,
  min_battery_score: null,
  min_build_score: null,
  min_keyboard_score: null,
  min_cpu_score: null,
  min_gpu_score: null,
  min_display_score: null,
  min_value_score: null,
}

export function toMetricQuery(
  filters: Record<MetricFilterKey, number | null>
): Partial<Record<MetricFilterKey, number>> {
  const query: Partial<Record<MetricFilterKey, number>> = {}
  for (const def of METRIC_FILTER_DEFS) {
    const value = filters[def.key]
    if (value != null) query[def.key] = value
  }
  return query
}

/**
 * Map a 0-100 score to its bilingual label and color tier.
 * 0 = inactive/any, >=80 exceptional, >=60 great, otherwise acceptable.
 */
export function getScoreTier(score: number, lang: 'ar' | 'en'): ScoreTier {
  const isAr = lang === 'ar'

  if (!score || score <= 0) {
    return {
      label: isAr ? 'الكل' : 'Any',
      colorClass: 'text-[var(--text-muted)]',
      badgeClass: 'bg-[var(--bg-raised)] text-[var(--text-muted)] border-[var(--border-subtle)]',
      accentClass: 'accent-[var(--text-muted)]',
    }
  }

  if (score >= 80) {
    return {
      label: isAr ? 'فائق (+80)' : 'Exceptional (+80)',
      colorClass: 'text-[var(--gold-bright)]',
      badgeClass: 'bg-[var(--gold-dim)] text-[var(--gold-bright)] border-[rgba(233,185,73,0.4)]',
      accentClass: 'accent-[var(--gold)]',
    }
  }

  if (score >= 60) {
    return {
      label: isAr ? 'جيد جداً (+60)' : 'Great (+60)',
      colorClass: 'text-[var(--text-primary)]',
      badgeClass: 'bg-[var(--bg-raised)] text-[var(--text-primary)] border-[var(--border-strong)]',
      accentClass: 'accent-[var(--cyan)]',
    }
  }

  return {
    label: isAr ? 'مقبول' : 'Acceptable',
    colorClass: 'text-[var(--danger)]',
    badgeClass: 'bg-[var(--danger-dim)] text-[var(--danger)] border-[rgba(248,113,113,0.4)]',
    accentClass: 'accent-[var(--danger)]',
  }
}
