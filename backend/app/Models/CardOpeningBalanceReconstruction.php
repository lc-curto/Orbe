<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class CardOpeningBalanceReconstruction extends Model
{
    protected $fillable = [
        'opening_balance_id',
        'invoice_id',
        'description',
        'purchase_amount',
        'installments_count',
        'current_installment_number',
        'current_amount',
        'first_installment_month',
        'installment_schedule',
    ];

    protected $casts = [
        'purchase_amount' => 'decimal:4',
        'current_amount' => 'decimal:4',
        'installments_count' => 'integer',
        'current_installment_number' => 'integer',
        'first_installment_month' => 'date',
        'installment_schedule' => 'array',
    ];

    public function openingBalance()
    {
        return $this->belongsTo(CardOpeningBalance::class);
    }

    public function invoice()
    {
        return $this->belongsTo(CardInvoice::class);
    }

    public function installments()
    {
        return $this->hasMany(CardOpeningBalanceReconstructionInstallment::class, 'reconstruction_id');
    }
}
