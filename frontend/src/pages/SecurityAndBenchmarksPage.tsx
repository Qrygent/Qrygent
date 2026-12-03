import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gauge, ShieldCheck } from 'lucide-react';
import { SecurityPage } from './SecurityPage';
import { BenchmarksPage } from './BenchmarksPage';

export function SecurityAndBenchmarksPage({
  initialTab = 'security',
}: {
  initialTab?: 'security' | 'benchmarks';
}) {
  const [tab, setTab] = useState<'security' | 'benchmarks'>(initialTab);
  const navigate = useNavigate();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleSelect = (next: 'security' | 'benchmarks') => {
    setTab(next);
    navigate(next === 'security' ? '/app/security' : '/app/benchmarks', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Security monitoring and cryptographic benchmarks"
        className="inline-flex flex-wrap border border-[#E2DFD7] bg-[#EFECE4] p-1 rounded-[2px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'security'}
          onClick={() => handleSelect('security')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors rounded-[2px] ${
            tab === 'security'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Security Audit Log
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'benchmarks'}
          onClick={() => handleSelect('benchmarks')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors rounded-[2px] ${
            tab === 'benchmarks'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          NIST FIPS 204 Benchmarks
        </button>
      </div>

      {tab === 'security' ? <SecurityPage /> : <BenchmarksPage />}
    </div>
  );
}

