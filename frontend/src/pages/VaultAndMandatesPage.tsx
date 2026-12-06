import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCheck2, Vault } from 'lucide-react';
import { VaultPage } from './VaultPage';
import { MandatesPage } from './MandatesPage';

export function VaultAndMandatesPage({
  initialTab = 'vault',
}: {
  initialTab?: 'vault' | 'mandates';
}) {
  const [tab, setTab] = useState<'vault' | 'mandates'>(initialTab);
  const navigate = useNavigate();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleSelect = (next: 'vault' | 'mandates') => {
    setTab(next);
    navigate(next === 'vault' ? '/app/vault' : '/app/mandates', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Vault custody and AI spending rules"
        className="inline-flex flex-wrap border border-[#E2DFD7] bg-[#EFECE4] p-1 rounded-[2px]"
      >
        <button
          type="button"
          role="tab"
          data-tour="tab-vault"
          aria-selected={tab === 'vault'}
          onClick={() => handleSelect('vault')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors rounded-[2px] ${
            tab === 'vault'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
          }`}
        >
          <Vault className="w-3.5 h-3.5" />
          Vault Custody (Deposit / Withdraw)
        </button>
        <button
          type="button"
          role="tab"
          data-tour="tab-mandates"
          aria-selected={tab === 'mandates'}
          onClick={() => handleSelect('mandates')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors rounded-[2px] ${
            tab === 'mandates'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          AI Spending Rules (Mandates)
        </button>
      </div>

      {tab === 'vault' ? <VaultPage /> : <MandatesPage />}
    </div>
  );
}

