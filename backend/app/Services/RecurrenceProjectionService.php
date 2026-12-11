<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\RecurrenceOccurrence;
use App\Models\RecurrenceSchedule;
use Illuminate\Support\Carbon;

final class RecurrenceProjectionService
{
    /**
     * Build virtual cash-flow items for the requested window without writing
     * occurrences as a side effect of a financial read.
     *
     * Persisted occurrence overrides take precedence over the schedule.
     *
     * @return array<int, array{id:string, recurrence_schedule_id:int, recurrence_occurrence_id:?int, date:string, amount:string, nature:string, label:string, state:string}>
     */
    public function forWindow(int $userId, string $windowStart, string $windowEnd): array
    {
        $schedules = RecurrenceSchedule::query()
            ->where('user_id', $userId)
            ->where('status', 'ACTIVE')
            ->where('first_occurrence_at', '<=', $windowEnd.' 23:59:59')
            ->where(function ($query) use ($windowStart): void {
                $query->whereNull('end_at')->orWhere('end_at', '>=', $windowStart.' 00:00:00');
            })
            ->with(['occurrences' => function ($query) use ($userId, $windowStart, $windowEnd): void {
                $query->where('user_id', $userId)
                    ->whereBetween('scheduled_at', [$windowStart.' 00:00:00', $windowEnd.' 23:59:59']);
            }])
            ->get();

        $items = [];

        foreach ($schedules as $schedule) {
            $overrides = $schedule->occurrences->keyBy(
                static fn (RecurrenceOccurrence $occurrence): string => $occurrence->scheduled_at->toDateString(),
            );
            $date = Carbon::parse($schedule->first_occurrence_at);
            $endDate = $schedule->end_at !== null && Carbon::parse($schedule->end_at)->toDateString() < $windowEnd
                ? Carbon::parse($schedule->end_at)->toDateString()
                : $windowEnd;
            $end = Carbon::parse($endDate)->endOfDay();

            while ($date->toDateString() < $windowStart) {
                $date = $this->nextDate($date, $schedule->frequency);
            }

            while ($date->lte($end)) {
                $dateKey = $date->toDateString();
                $occurrence = $overrides->get($dateKey);

                if ($occurrence === null || in_array($occurrence->state, ['PENDING', 'REALIZED'], true)) {
                    $amount = (string) ($occurrence?->amount ?? $schedule->amount);
                    if (bccomp($amount, '0', 4) > 0) {
                        $description = $occurrence !== null ? $occurrence->description : $schedule->description;
                        $items[] = [
                            'id' => 'recurrence-'.$schedule->id.'-'.$dateKey,
                            'recurrence_schedule_id' => (int) $schedule->id,
                            'recurrence_occurrence_id' => $occurrence?->id,
                            'date' => $occurrence?->state === 'REALIZED' && $occurrence->effective_at !== null
                                ? $occurrence->effective_at->toDateString()
                                : $dateKey,
                            'amount' => bcadd($amount, '0', 4),
                            'nature' => $schedule->nature,
                            'label' => $description ?: ($schedule->nature === 'INCOME' ? 'Rendimento recorrente' : 'Gasto recorrente'),
                            'state' => $occurrence?->state ?? 'PENDING',
                            'operation_id' => $occurrence?->operation_id,
                            'effective_at' => $occurrence?->effective_at?->toDateString(),
                        ];
                    }
                }

                $date = $this->nextDate($date, $schedule->frequency);
            }
        }

        return $items;
    }

    private function nextDate(Carbon $date, string $frequency): Carbon
    {
        return match ($frequency) {
            'DAILY' => $date->copy()->addDay(),
            'WEEKLY' => $date->copy()->addWeek(),
            'MONTHLY' => $date->copy()->addMonthNoOverflow(),
            default => $date->copy()->addMonthNoOverflow(),
        };
    }
}
