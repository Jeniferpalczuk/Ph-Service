import Image from 'next/image';
import './BrandLogo.css';

export default function BrandLogo({ className = '', priority = false }: { className?: string; priority?: boolean }) {
    return (
        <Image
            src="/cakto-logo.png"
            alt="CAKTO"
            width={2172}
            height={724}
            sizes="(max-width: 900px) 220px, 280px"
            className={`brand-logo ${className}`}
            priority={priority}
        />
    );
}
