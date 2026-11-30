import {
  ShoppingCart, Car, UtensilsCrossed, Receipt, Clapperboard, HeartPulse, ShoppingBag, PiggyBank, CircleEllipsis,
  House, Plane, Gift, GraduationCap, Baby, Dog, Fuel, Smartphone, Wifi, Dumbbell, Coffee, Shirt, Wrench, Briefcase,
  Bus, Music, BookOpen, Store, Tag, Banknote, CreditCard,
} from 'lucide-react';

export const CATEGORY_ICONS = {
  ShoppingCart, Car, UtensilsCrossed, Receipt, Clapperboard, HeartPulse, ShoppingBag, PiggyBank, CircleEllipsis,
  House, Plane, Gift, GraduationCap, Baby, Dog, Fuel, Smartphone, Wifi, Dumbbell, Coffee, Shirt, Wrench, Briefcase,
  Bus, Music, BookOpen, Store, Tag, Banknote, CreditCard,
};

export const iconFor = (name) => CATEGORY_ICONS[name] || Tag;
