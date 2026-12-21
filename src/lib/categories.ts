import { BedDouble, Beer, Car, CircleEllipsis, Fuel, MountainSnow, ShoppingBag, ShoppingBasket, Ticket, UtensilsCrossed, type LucideIcon } from 'lucide-react'

export const CATEGORIES: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'food', label: 'Food', icon: UtensilsCrossed },
  { value: 'accommodation', label: 'Accommodation', icon: BedDouble },
  { value: 'transport', label: 'Transport', icon: Car },
  { value: 'fuel', label: 'Fuel', icon: Fuel },
  { value: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { value: 'activities', label: 'Activities', icon: MountainSnow },
  { value: 'tickets', label: 'Tickets', icon: Ticket },
  { value: 'groceries', label: 'Groceries', icon: ShoppingBasket },
  { value: 'drinks', label: 'Drinks', icon: Beer },
  { value: 'other', label: 'Other', icon: CircleEllipsis },
]

export const getCategory = (value: string) => CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1]
export const categoryLabel = (value: string) => getCategory(value).label
