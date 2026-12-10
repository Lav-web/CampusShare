
const KIT_ID = 4;
const TOTAL_REQUESTS = 50;

// Paste a valid STUDENT JWT here (not an admin token).
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdHVkZW50SWQiOiIxIiwicm9sZSI6InN0dWRlbnQiLCJpYXQiOjE3OTQwNzY3NjAsImV4cCI6MTc5NDA4Mzk2MH0.6zayRlCECjPDoyPCeVSRioRX_kQUcpaIRSr_q7Qg1x4';

// Use the three test students repeatedly.
const requests = Array.from({ length: TOTAL_REQUESTS }, (_, index) => ({
    student_id: (index % 3) + 1,
    kit_id: KIT_ID
}));

async function reserveKit(student) {
    try {
        const response = await fetch('http://localhost:3000/api/reservations', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${TOKEN}`
            },
            body: JSON.stringify(student)
        });

        const result = await response.json();

        return {
            student_id: student.student_id,
            status: response.status,
            error: result.error || null,
            message: result.message || ''
        };
    } catch (error) {
        return {
            student_id: student.student_id,
            status: 0,
            error: 'REQUEST_FAILED',
            message: error.message
        };
    }
}

async function main() {
    if (TOKEN === 'PASTE_STUDENT_JWT_HERE' || !TOKEN.trim()) {
        console.log('ERROR: Please paste a valid student JWT into the TOKEN variable.');
        return;
    }

    console.log(`Sending ${TOTAL_REQUESTS} requests for Kit ${KIT_ID}...`);

    const results = await Promise.all(
        requests.map(reserveKit)
    );

    const successes = results.filter(r => r.status === 201);
    const conflicts = results.filter(r => r.status === 409);
    const otherFailures = results.filter(
        r => r.status !== 201 && r.status !== 409
    );

    console.log('\n--- SUMMARY ---');
    console.log('Total requests:', results.length);
    console.log('Successful reservations:', successes.length);
    console.log('Conflicts (HTTP 409):', conflicts.length);
    console.log('Other failures:', otherFailures.length);

    console.log('\n--- ERROR TYPES ---');
    console.table(
        Object.entries(
            results.reduce((counts, result) => {
                const key = result.error || 'SUCCESS';
                counts[key] = (counts[key] || 0) + 1;
                return counts;
            }, {})
        ).map(([error, count]) => ({ error, count }))
    );

    if (otherFailures.length > 0) {
        console.log('\n--- OTHER FAILURE DETAILS ---');
        console.table(otherFailures);
    }
}

main();
