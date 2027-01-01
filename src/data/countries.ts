import type { CountryCode } from '../types/app';

export interface CountryDialInfo {
  code: CountryCode;
  nameAr: string;
  nameEn: string;
  dialCode: string;
  placeholder: string;
}

export const ARAB_AND_TURKEY_COUNTRIES: CountryDialInfo[] = [
  { code: 'DZ', nameAr: 'الجزائر', nameEn: 'Algeria', dialCode: '+213', placeholder: '551 234 567' },
  { code: 'SA', nameAr: 'السعودية', nameEn: 'Saudi Arabia', dialCode: '+966', placeholder: '50 123 4567' },
  { code: 'EG', nameAr: 'مصر', nameEn: 'Egypt', dialCode: '+20', placeholder: '100 123 4567' },
  { code: 'MA', nameAr: 'المغرب', nameEn: 'Morocco', dialCode: '+212', placeholder: '612 345 678' },
  { code: 'TN', nameAr: 'تونس', nameEn: 'Tunisia', dialCode: '+216', placeholder: '20 123 456' },
  { code: 'AE', nameAr: 'الإمارات', nameEn: 'UAE', dialCode: '+971', placeholder: '50 123 4567' },
  { code: 'KW', nameAr: 'الكويت', nameEn: 'Kuwait', dialCode: '+965', placeholder: '5012 3456' },
  { code: 'QA', nameAr: 'قطر', nameEn: 'Qatar', dialCode: '+974', placeholder: '5512 3456' },
  { code: 'BH', nameAr: 'البحرين', nameEn: 'Bahrain', dialCode: '+973', placeholder: '3612 3456' },
  { code: 'OM', nameAr: 'عُمان', nameEn: 'Oman', dialCode: '+968', placeholder: '9212 3456' },
  { code: 'JO', nameAr: 'الأردن', nameEn: 'Jordan', dialCode: '+962', placeholder: '79 123 4567' },
  { code: 'LB', nameAr: 'لبنان', nameEn: 'Lebanon', dialCode: '+961', placeholder: '71 123 456' },
  { code: 'SY', nameAr: 'سوريا', nameEn: 'Syria', dialCode: '+963', placeholder: '944 123 456' },
  { code: 'IQ', nameAr: 'العراق', nameEn: 'Iraq', dialCode: '+964', placeholder: '770 123 4567' },
  { code: 'PS', nameAr: 'فلسطين', nameEn: 'Palestine', dialCode: '+970', placeholder: '59 123 4567' },
  { code: 'YE', nameAr: 'اليمن', nameEn: 'Yemen', dialCode: '+967', placeholder: '771 234 567' },
  { code: 'LY', nameAr: 'ليبيا', nameEn: 'Libya', dialCode: '+218', placeholder: '91 234 5678' },
  { code: 'SD', nameAr: 'السودان', nameEn: 'Sudan', dialCode: '+249', placeholder: '91 234 5678' },
  { code: 'MR', nameAr: 'موريتانيا', nameEn: 'Mauritania', dialCode: '+222', placeholder: '22 12 34 56' },
  { code: 'SO', nameAr: 'الصومال', nameEn: 'Somalia', dialCode: '+252', placeholder: '61 234 5678' },
  { code: 'DJ', nameAr: 'جيبوتي', nameEn: 'Djibouti', dialCode: '+253', placeholder: '77 12 34 56' },
  { code: 'KM', nameAr: 'جزر القمر', nameEn: 'Comoros', dialCode: '+269', placeholder: '321 23 45' },
  { code: 'TR', nameAr: 'تركيا', nameEn: 'Turkey', dialCode: '+90', placeholder: '532 123 4567' },
];

export function formatE164Phone(dialCode: string, rawInput: string): string {
  const cleanDial = dialCode.startsWith('+') ? dialCode : `+${dialCode.replace(/\D/g, '')}`;
  const trimmed = rawInput.trim();
  if (trimmed.startsWith('+')) {
    return `+${trimmed.replace(/\D/g, '')}`;
  }
  const digits = trimmed.replace(/\D/g, '').replace(/^0+/, '');
  const dialDigits = cleanDial.replace(/\D/g, '');
  if (digits.startsWith(dialDigits) && digits.length > dialDigits.length + 5) {
    return `+${digits}`;
  }
  return `${cleanDial}${digits}`;
}

export function getCountryNameAr(code?: string): string {
  if (!code) return 'الجزائر';
  const found = ARAB_AND_TURKEY_COUNTRIES.find((c) => c.code === code);
  return found ? found.nameAr : 'الجزائر';
}

