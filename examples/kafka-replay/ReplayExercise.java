import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.consumer.OffsetAndMetadata;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;

public final class ReplayExercise {
    private static final String TOPIC = "support-activity";
    private static final TopicPartition PARTITION = new TopicPartition(TOPIC, 0);
    private static final String GROUP = "projection-v1";
    private static final String AUDIT = "audit-v1";
    private static final Duration API_TIMEOUT = Duration.ofSeconds(12);
    private static final Path PROJECTION = Path.of("/tmp/training-replay-projection");
    private static final List<String> EVENTS = List.of("case-opened", "agent-assigned", "case-closed");

    private static Properties common() {
        var props = new Properties();
        props.put("bootstrap.servers", "127.0.0.1:9092");
        props.put("request.timeout.ms", "8000");
        props.put("default.api.timeout.ms", Long.toString(API_TIMEOUT.toMillis()));
        return props;
    }

    private static KafkaConsumer<String, String> consumer(String group) {
        var props = common();
        props.put("group.id", group);
        props.put("enable.auto.commit", "false");
        props.put("auto.offset.reset", "none");
        props.put("max.poll.records", "1");
        return new KafkaConsumer<>(props, new StringDeserializer(), new StringDeserializer());
    }

    private static Long committed(KafkaConsumer<String, String> client) {
        var value = client.committed(Set.of(PARTITION), API_TIMEOUT).get(PARTITION);
        return value == null ? null : value.offset();
    }

    private static void seed() throws Exception {
        var props = common();
        props.put("acks", "all");
        try (var producer = new KafkaProducer<>(props, new StringSerializer(), new StringSerializer())) {
            for (int i = 0; i < EVENTS.size(); i++) {
                var record = new ProducerRecord<>(TOPIC, 0, "case-71", EVENTS.get(i));
                var metadata = producer.send(record).get(12, TimeUnit.SECONDS);
                if (metadata.partition() != 0 || metadata.offset() != i) {
                    throw new IllegalStateException("Expected a fresh single-partition topic");
                }
            }
        }
        System.out.println("LAB seeded=3");
    }

    private static ConsumerRecord<String, String> next(KafkaConsumer<String, String> client) {
        long start = System.nanoTime();
        while (System.nanoTime() - start < API_TIMEOUT.toNanos()) {
            var batch = client.poll(Duration.ofMillis(300));
            if (!batch.isEmpty()) return batch.iterator().next();
        }
        throw new IllegalStateException("No record within the poll deadline");
    }

    private static boolean apply(ConsumerRecord<String, String> record) throws Exception {
        Files.createDirectories(PROJECTION);
        var path = PROJECTION.resolve(Long.toString(record.offset()));
        try {
            Files.writeString(path, record.value(), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            return true;
        } catch (FileAlreadyExistsException duplicate) {
            if (!Files.readString(path).equals(record.value())) {
                throw new IllegalStateException("Existing projection differs from the record", duplicate);
            }
            return false;
        }
    }

    private static void projection(boolean exitBeforeCommit) throws Exception {
        try (var client = consumer(GROUP)) {
            client.assign(List.of(PARTITION));
            Long checkpoint = committed(client);
            client.seek(PARTITION, checkpoint == null ? 0L : checkpoint);
            var record = next(client);
            boolean applied = apply(record);
            System.out.printf("LAB previous=%s delivered=%d event=%s effect=%s%n",
                checkpoint, record.offset(), record.value(), applied ? "new" : "duplicate");
            System.out.flush();
            if (exitBeforeCommit) Runtime.getRuntime().halt(23);
            long nextOffset = record.offset() + 1;
            client.commitSync(Map.of(PARTITION, new OffsetAndMetadata(nextOffset)), API_TIMEOUT);
            System.out.printf("LAB committed=%d%n", committed(client));
        }
    }

    private static void audit() {
        try (var client = consumer(AUDIT)) {
            client.assign(List.of(PARTITION));
            if (committed(client) != null) throw new IllegalStateException("Expected a fresh audit group");
            client.seekToBeginning(List.of(PARTITION));
            for (int i = 0; i < EVENTS.size(); i++) {
                var record = next(client);
                System.out.printf("LAB audit=%d:%s%n", record.offset(), record.value());
            }
            System.out.printf("LAB audit-checkpoint=%s%n", committed(client));
        }
    }

    public static void main(String[] args) throws Exception {
        switch (args[0]) {
            case "seed" -> seed();
            case "apply" -> projection(false);
            case "interrupt" -> projection(true);
            case "audit" -> audit();
            case "offset" -> {
                try (var client = consumer(GROUP)) {
                    System.out.printf("LAB projection-checkpoint=%s%n", committed(client));
                }
            }
            default -> throw new IllegalArgumentException("Unknown exercise step");
        }
    }
}
